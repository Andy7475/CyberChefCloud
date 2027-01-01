/**
 * @author CyberChefCloud
 * @copyright Crown Copyright 2026
 * @license Apache-2.0
 */

import Operation from "../Operation.mjs";
import OperationError from "../errors/OperationError.mjs";
import { EMBEDDING_MODELS, embedTexts, rankBySimilarity } from "../lib/localai/TextEmbedding.mjs";

const DELIMITERS = [
    { name: "Line feed", value: "\\n" },
    { name: "CRLF", value: "\\r\\n" },
    { name: "Blank line (paragraphs)", value: "\\n\\n" },
    { name: "Comma", value: "," },
    { name: "Semi-colon", value: ";" },
    { name: "Tab", value: "\\t" }
];

/**
 * Text Similarity operation
 */
class TextSimilarity extends Operation {

    /**
     * TextSimilarity constructor
     */
    constructor() {
        super();

        this.name = "Text Similarity";
        this.module = "LocalAI";
        this.description = [
            "Splits the input into lines (or by another delimiter) and ranks them by how close their meaning is to <code>Compare With</code>, closest first. It compares meaning rather than spelling, so <code>pets</code> finds 'The cat slept all afternoon'.",
            "<br><br>",
            "The model runs in your browser, and the text is not sent to a server. The model is downloaded the first time it is used and then kept in this browser; <code>Local LLM Models</code> can list and delete it.",
            "<br><br>",
            "<b>Arguments:</b>",
            "<ul>",
            "<li><b>Delimiter</b>: what separates the pieces of text. Choose one or type your own. Empty pieces are left out.</li>",
            "<li><b>Model</b>: the English model is smaller and faster. The other one also matches text across languages. You can also enter a Hugging Face repository that has an ONNX sentence embedding model.</li>",
            "<li><b>Show Scores</b>: puts the score and a tab before each piece. 1 is the same meaning and about 0 is unrelated. Use scores to compare pieces within one result; a good match often scores only 0.3 to 0.6.</li>",
            "<li><b>Maximum Results</b>: 0 shows everything.</li>",
            "<li><b>Minimum Score</b>: leaves out pieces that score lower. -1 keeps everything.</li>",
            "</ul>",
            "Only about the first 350 words of each piece are compared."
        ].join("\n");
        this.infoURL = "https://wikipedia.org/wiki/Sentence_embedding";
        this.inputType = "string";
        this.outputType = "string";
        this.manualBake = true;
        this.args = [
            {
                "name": "Compare With",
                "type": "string",
                "value": ""
            },
            {
                "name": "Delimiter",
                "type": "editableOptionShort",
                "value": DELIMITERS
            },
            {
                "name": "Model",
                "type": "editableOption",
                "value": EMBEDDING_MODELS.map(m => ({ name: m.label, value: m.label }))
            },
            {
                "name": "Show Scores",
                "type": "boolean",
                "value": true
            },
            {
                "name": "Maximum Results",
                "type": "number",
                "value": 0,
                "min": 0
            },
            {
                "name": "Minimum Score",
                "type": "number",
                "value": -1,
                "min": -1,
                "max": 1,
                "step": 0.05
            }
        ];
    }

    /**
     * @param {string} input
     * @param {Object[]} args
     * @returns {string}
     */
    async run(input, args) {
        const [query, delimiter, model, showScores, maxResults, minScore] = args;

        if (!query.trim()) throw new OperationError("Enter the text to compare each line with in 'Compare With'.");
        if (!delimiter) throw new OperationError("Choose a delimiter, or type the text that separates the pieces to compare.");

        const pieces = input.split(delimiter).filter(piece => piece.trim());
        if (!pieces.length) return "";

        let ranked = await rankBySimilarity(query, pieces, texts => embedTexts(texts, model));
        ranked = ranked.filter(r => r.score >= minScore);
        if (maxResults > 0) ranked = ranked.slice(0, maxResults);

        return ranked
            .map(r => showScores ? `${r.score.toFixed(3)}\t${r.text}` : r.text)
            .join(delimiter);
    }

}

export default TextSimilarity;
