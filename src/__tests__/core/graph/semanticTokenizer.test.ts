import * as fs from "fs";
import * as path from "path";
import {
  createWordPieceTokenizer,
  type WordPieceTokenizerJson,
} from "../../../core/graph/semanticTokenizer";

const ROOT = path.join(__dirname, "..", "..", "..", "..");
const MODEL_DIR = path.join(
  ROOT,
  "flow-assets",
  "models",
  "Xenova",
  "all-MiniLM-L6-v2",
);
const FIXTURES = path.join(
  ROOT,
  "src",
  "__tests__",
  "fixtures",
  "semanticModelFixtures.json",
);

const tokenizerJson = JSON.parse(
  fs.readFileSync(path.join(MODEL_DIR, "tokenizer.json"), "utf8"),
) as WordPieceTokenizerJson;
const fixtures = JSON.parse(fs.readFileSync(FIXTURES, "utf8")) as {
  tokens: Array<{ text: string; ids: number[] }>;
};

describe("createWordPieceTokenizer", () => {
  const tokenizer = createWordPieceTokenizer(tokenizerJson);

  it.each(fixtures.tokens.map((t) => [JSON.stringify(t.text).slice(0, 40), t]))(
    "matches transformers.js ids for %s",
    (_label, sample) => {
      expect(tokenizer.encode(sample.text, 512)).toEqual(sample.ids);
    },
  );

  it("caps at maxTokens including [CLS] and [SEP]", () => {
    const ids = tokenizer.encode("word ".repeat(400));
    expect(ids).toHaveLength(256);
    expect(ids[0]).toBe(tokenizerJson.model.vocab["[CLS]"]);
    expect(ids[255]).toBe(tokenizerJson.model.vocab["[SEP]"]);
    expect(tokenizer.encode("word ".repeat(400), 10)).toHaveLength(10);
  });

  it("encodes empty text as [CLS] [SEP]", () => {
    expect(tokenizer.encode("")).toEqual([
      tokenizerJson.model.vocab["[CLS]"],
      tokenizerJson.model.vocab["[SEP]"],
    ]);
  });
});
