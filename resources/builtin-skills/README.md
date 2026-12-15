# Bundled Skills

These skills are shipped as offline application resources. They are available in the Skills page and can be disabled individually. Their files remain in the installation resources and are not copied into a workspace or user-editable global Skills directory.

| Skill | Upstream snapshot | License | Local adaptation |
| --- | --- | --- | --- |
| `frontend-design` | [anthropics/skills `c82f95b`](https://github.com/anthropics/skills/tree/c82f95b/skills/frontend-design) | Apache-2.0, see `frontend-design/LICENSE.txt` | Appended Refraction-specific design preferences and clarified when to ask questions. |
| `web-design-guidelines` | [vercel-labs/agent-skills `18e8440`](https://github.com/vercel-labs/agent-skills/tree/18e8440/skills/web-design-guidelines) | MIT, declared by upstream README; the local MIT text is in `web-design-guidelines/LICENSE` because upstream has no standalone license file | Defaults an unspecified review to the relevant current workspace UI files. |
| `verification-before-completion` | [obra/superpowers `522986d`](https://github.com/obra/superpowers/tree/522986d/skills/verification-before-completion) | MIT, see `verification-before-completion/LICENSE` | No prompt changes. |
| `personal-library` | Written for Refraction Agent | MIT, covered by the repository license | Saves requested conversation content to the active workspace `资料库/` folder as dated Markdown, with fixed category directories and metadata. |

The Vercel rules snapshot in `web-design-guidelines/references/command.md` is pinned to upstream commit `434b7f91364665f2f733b310ec54809bf8f37937`. Its SHA-256 is `d246b026f4f29b5823a9cc857f9edf3d2507002e055e32040cadeaf3b38e0234`.

The skills contain instructions and local references only. They do not install packages or fetch rules from the network.
