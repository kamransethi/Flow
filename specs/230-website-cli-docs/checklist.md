# Requirements checklist: website-cli-docs

- [ ] Every requirement has a numbered FR id and an AC that a check verifies.
- [ ] Plan names the test layer and the files or areas touched.
- [ ] Tasks cover every FR (and AC) and are checked before Status: Implemented.
- [ ] Mockups, research notes and evaluation reports are tracked under this spec folder.
- [ ] Linked checks/tests pass and `npm run gate` is green.
- [ ] README preview screenshots (desktop + mobile) visually checked and tracked.
- [ ] Docs build + built-HTML assertions pass; live URL checks pass after deploy.
- [ ] No publish/post/secret read; `CREDENTIALS.env` untouched; existing commits/worktrees preserved.
