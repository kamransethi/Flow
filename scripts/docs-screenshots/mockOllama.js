// A tiny Ollama stand-in so AI features show real streamed output in
// documentation screenshots. Canned replies, chosen from the prompt text.
const http = require("http");

function reply(prompt) {
  const p = prompt.toLowerCase();
  if (p.includes("summar")) {
    return "The page sets out how note management cuts capturing and filing a new note from 9 minutes to 3 minutes. It keeps every tag rule, adds one capture form, and lists four requirements. REQ-02 (linking related notes and flagging broken links) is blocked and is the main risk to the date.";
  }
  if (p.includes("clarif") || p.includes("explain")) {
    return "A backlink is a link from another note that points to this note. Tags group notes by topic, so the workspace can filter and search them even when they sit in different folders.";
  }
  if (p.includes("commit")) {
    return "docs: add note management requirements and release plan";
  }
  if (p.includes("image") || p.includes("describe")) {
    return "A flow diagram with four boxes joined by arrows: a capture form, a tag check, an editor review, and a filed note.";
  }
  return "Cut the time to capture and file a new note from 9 minutes to 3 minutes without losing a single link.";
}

function start(port = 11435) {
  const server = http.createServer((req, res) => {
    const json = (o) => {
      res.setHeader("content-type", "application/json");
      res.end(JSON.stringify(o));
    };
    if (req.url === "/api/tags") {
      return json({
        models: [
          { name: "llama3.2:3b", model: "llama3.2:3b" },
          { name: "llama3.2-vision:latest", model: "llama3.2-vision:latest" },
        ],
      });
    }
    if (req.url === "/api/version") return json({ version: "0.5.0" });
    if (req.url === "/api/chat") {
      let body = "";
      req.on("data", (c) => (body += c));
      req.on("end", () => {
        let prompt = "";
        try {
          const m = JSON.parse(body).messages || [];
          prompt = m.map((x) => x.content).join("\n");
        } catch {
          // keep empty prompt
        }
        const words = reply(prompt).split(" ");
        res.setHeader("content-type", "application/x-ndjson");
        let i = 0;
        const tick = () => {
          if (i < words.length) {
            res.write(
              JSON.stringify({
                message: {
                  role: "assistant",
                  content: (i ? " " : "") + words[i],
                },
                done: false,
              }) + "\n",
            );
            i++;
            setTimeout(tick, 15);
          } else {
            res.end(
              JSON.stringify({ message: { content: "" }, done: true }) + "\n",
            );
          }
        };
        tick();
      });
      return undefined;
    }
    res.statusCode = 404;
    return res.end("not found");
  });
  return new Promise((resolve) =>
    server.listen(port, "127.0.0.1", () => resolve(server)),
  );
}

module.exports = { start };
