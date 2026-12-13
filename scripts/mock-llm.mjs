/**
 * 本地 mock LLM（OpenAI chat/completions 兼容，SSE 流式）。
 * 用途：没有 API Key 时也能把「prompt → 流式 → 工具调用 → 审批」整条链路跑通。
 *
 * 行为是确定性的：
 *   第一轮 → 先流式吐一句话，再发一个 write 工具调用（会触发审批）
 *   第二轮（上下文里已有 tool 结果）→ 流式吐结论文本
 *
 * 用法：node scripts/mock-llm.mjs [port]
 * 然后在 models.json 里配置：
 *   { "providers": { "mock": {
 *       "baseUrl": "http://127.0.0.1:8787/v1", "apiKey": "sk-mock",
 *       "api": "openai-completions",
 *       "models": [{ "id": "mock-1", "name": "Mock 1", "contextWindow": 32000, "maxTokens": 4096 }]
 *   } } }
 */
import { createServer } from "node:http";

const PORT = Number(process.argv[2] ?? 8787);
const DELAY = Number(process.env.MOCK_DELAY_MS ?? 40);

function chunk(delta, finish = null) {
  return {
    id: "chatcmpl-mock",
    object: "chat.completion.chunk",
    created: Math.floor(Date.now() / 1000),
    model: "mock-1",
    choices: [{ index: 0, delta, finish_reason: finish }],
  };
}

function sse(res, payload) {
  res.write(`data: ${JSON.stringify(payload)}\n\n`);
}

const wait = (ms) => new Promise((r) => setTimeout(r, ms));

const server = createServer(async (req, res) => {
  if (req.method === "GET" && req.url?.startsWith("/v1/models")) {
    res.writeHead(200, { "content-type": "application/json" });
    res.end(JSON.stringify({ object: "list", data: [{ id: "mock-1", object: "model" }] }));
    return;
  }

  if (req.method !== "POST" || !req.url?.startsWith("/v1/chat/completions")) {
    res.writeHead(404).end("not found");
    return;
  }

  const raw = await new Promise((resolve) => {
    let buf = "";
    req.on("data", (c) => (buf += c));
    req.on("end", () => resolve(buf));
  });

  let body = {};
  try {
    body = JSON.parse(raw);
  } catch {
    res.writeHead(400).end("bad json");
    return;
  }

  const messages = body.messages ?? [];
  const hasToolResult = messages.some((m) => m.role === "tool");
  const lastUser = [...messages].reverse().find((m) => m.role === "user");
  const userText = typeof lastUser?.content === "string" ? lastUser.content : "";
  const toolNames = (body.tools ?? []).map((t) => t.function?.name).filter(Boolean);

  console.log(
    `[mock] 请求 messages=${messages.length} tools=[${toolNames.join(",")}] hasToolResult=${hasToolResult} user=${JSON.stringify(userText.slice(0, 40))}`,
  );

  res.writeHead(200, {
    "content-type": "text/event-stream",
    "cache-control": "no-cache",
    connection: "keep-alive",
  });

  const streamUsage = body.stream_options?.include_usage;
  sse(res, chunk({ role: "assistant" }));

  if (!hasToolResult) {
    for (const piece of ["我先把这个结论", "写进 ", "mock-note.md", "。"]) {
      await wait(DELAY);
      sse(res, chunk({ content: piece }));
    }

    // 工具调用：分片发 arguments，验证流式拼接
    const toolName = toolNames.includes("write") ? "write" : toolNames[0] ?? "write";
    const args = JSON.stringify({ path: "mock-note.md", content: "hello from mock llm\n" });
    const half = Math.ceil(args.length / 2);
    await wait(DELAY);
    sse(
      res,
      chunk({
        tool_calls: [
          { index: 0, id: "call_mock_1", type: "function", function: { name: toolName, arguments: args.slice(0, half) } },
        ],
      }),
    );
    await wait(DELAY);
    sse(
      res,
      chunk({
        tool_calls: [{ index: 0, function: { arguments: args.slice(half) } }],
      }),
    );
    sse(res, chunk({}, "tool_calls"));
  } else {
    const text = `文件已写入。工具返回结果已收到（共 ${messages.length} 条上下文）。`;
    for (const piece of text.match(/.{1,6}/g) ?? [text]) {
      await wait(DELAY);
      sse(res, chunk({ content: piece }));
    }
    sse(res, chunk({}, "stop"));
  }

  if (streamUsage) {
    sse(res, {
      id: "chatcmpl-mock",
      object: "chat.completion.chunk",
      created: Math.floor(Date.now() / 1000),
      model: "mock-1",
      choices: [],
      usage: { prompt_tokens: 120, completion_tokens: 24, total_tokens: 144 },
    });
  }

  res.write("data: [DONE]\n\n");
  res.end();
});

server.listen(PORT, "127.0.0.1", () => {
  console.log(`[mock] OpenAI 兼容服务已启动：http://127.0.0.1:${PORT}/v1`);
});
