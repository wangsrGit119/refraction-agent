---
name: personal-library
description: >-
  Save useful information from this conversation into the user's local library when they ask to add, save, archive, collect, or organize an answer, plan, decision, note, or other content in their library or knowledge base. Trigger on requests such as “放进资料库”, “加入资料库”, “存到知识库”, “把这段记下来”, “归档这份回答”, “save this to my library”, or “add this to my knowledge base”. When this intent appears, follow the local library path, category, date, and Markdown format rules in this skill automatically. Do not activate for a general discussion about libraries when the user is not asking to save content.
---

# Personal library

Use this skill whenever the user wants information from the conversation preserved in their library. The user should not need to select this Skill manually. Treat a direct request to save or archive content as authorization to perform the file write.

## Storage location

- Use the absolute library directory supplied in the system instructions for this application.
- Save entries under `<library root>/<类别>/`.
- The library is shared across all workspaces on this device. Do not create a separate copy inside a workspace.
- Create the library root and category directory when needed.
- Keep all library files inside the supplied library root.
- The Library page browses this directory regardless of the active workspace.

## Categories

Choose one of these fixed category folder names. Use `其他` when no category fits.

- `工作` — project notes, meeting notes, work plans, business information, and professional decisions.
- `学习` — explanations, study notes, research summaries, and learning plans.
- `生活` — personal plans, household information, travel, food, and general life notes.
- `健康` — health questions, care plans, exercise, and nutrition. Preserve uncertainty and do not turn general information into a diagnosis.
- `财务` — budgets, expense notes, and financial planning. Preserve assumptions and distinguish estimates from confirmed figures.
- `其他` — anything that does not fit the categories above.

## Date and filename

- Use the current local calendar date when creating or updating an entry. Format it as `YYYY-MM-DD`.
- Name each file `YYYY-MM-DD-short-title.md`. Use a concise lowercase ASCII slug after the date, with hyphens between words. For Chinese titles, use a short meaningful pinyin or English slug. Example: `2026-12-15-baby-food-plan.md`.
- If a file with the same date and slug already exists, update that entry instead of making a duplicate. Keep its original creation date and set `updated` to the current date in the front matter.
- Never put a date in a category directory name. Dates belong in the filename and front matter.

## File format

- Store entries as UTF-8 Markdown (`.md`) only. Do not create HTML, PDF, DOCX, JSON, or plain text library entries.
- Begin every entry with YAML front matter in this exact shape:

  ```yaml
  ---
  title: "Short human-readable title"
  date: YYYY-MM-DD
  category: "工作"
  tags: ["tag-one", "tag-two"]
  source: "conversation"
  ---
  ```

- Add `updated: YYYY-MM-DD` only when revising an existing entry.
- After the front matter, use a clear Markdown heading and concise sections that fit the content. For a saved answer, preserve the useful question or context, the answer, and any concrete steps, dates, quantities, or constraints. Remove conversational filler.
- Use only information present in the conversation or files the user asked you to use. Do not invent missing facts. Mark uncertainty and estimates clearly.
- Write the entry in the language used by the user for the request unless they specify another language.
- Keep the original meaning. If the requested content is too broad to fit in one entry, create one focused entry and explain what it covers in your reply.

## Workflow

1. Identify the specific answer, decision, plan, or information the user wants saved. Include relevant context from the current conversation, not unrelated prior topics.
2. Choose one fixed category and today's local date.
3. Check the matching category folder for an existing entry with the same date and slug. Update it when it is the same subject.
4. Create or update the Markdown file at `<library root>/<类别>/YYYY-MM-DD-<slug>.md`.
5. Confirm the saved title and category in the response, and include a clickable Markdown link to the saved file using its absolute path. The library is shared across workspaces, so do not present its path as relative to the active workspace. If the write fails, state that clearly and do not claim it was saved.

When no save or archive intent is present, answer normally and do not add anything to the library.
