/**
 * Reads SKOS vocabularies (concept schemes, concepts, collections and the
 * links between them) for the Ontology Summary and Ontology Graph operations.
 *
 * A SKOS vocabulary has no classes: its terms are skos:Concepts, arranged in a
 * hierarchy by skos:broader / skos:narrower and grouped into
 * skos:ConceptSchemes. This module reads that structure so the operations can
 * show it the way they show a class hierarchy.
 *
 * All functions take a `select` function that runs a SPARQL SELECT (with the
 * usual prefixes added) and returns an array of binding Maps.
 *
 * @author CyberChefCloud
 * @copyright Crown Copyright 2026
 * @license Apache-2.0
 */

import { WELL_KNOWN_PREFIXES, langMatches } from "./RDF.mjs";
import { buildHierarchy } from "./OntologyModel.mjs";

const SKOS = WELL_KNOWN_PREFIXES.skos;
export const SKOS_BROADER = SKOS + "broader";
export const SKOS_NARROWER = SKOS + "narrower";
export const SKOS_RELATED = SKOS + "related";
export const SKOS_TOP_CONCEPT_OF = SKOS + "topConceptOf";
export const SKOS_HAS_TOP_CONCEPT = SKOS + "hasTopConcept";
export const SKOS_MEMBER = SKOS + "member";

/** Mapping properties, which link concepts to concepts in other schemes. */
export const SKOS_MAPPINGS = ["exactMatch", "closeMatch", "broadMatch", "narrowMatch", "relatedMatch"].map(m => SKOS + m);

/** Literal-valued SKOS annotations read per concept, as [predicate, key]. */
const CONCEPT_NOTES = [
    [SKOS + "notation", "notations"],
    [SKOS + "altLabel", "altLabels"],
    [SKOS + "scopeNote", "scopeNotes"],
    [SKOS + "example", "examples"],
    [SKOS + "note", "notes"],
    [SKOS + "historyNote", "historyNotes"],
    [SKOS + "editorialNote", "editorialNotes"],
    [SKOS + "changeNote", "changeNotes"],
];

/** Titles of a concept scheme, best first. */
const TITLE_PREDICATES = [
    WELL_KNOWN_PREFIXES.dcterms + "title",
    WELL_KNOWN_PREFIXES.dc + "title",
    SKOS + "prefLabel",
    WELL_KNOWN_PREFIXES.rdfs + "label",
];

/**
 * Reads the SKOS structure of the data.
 *
 * Concepts are IRIs typed skos:Concept (or a subclass of it), or used in
 * skos:broader, skos:narrower, skos:hasTopConcept or skos:topConceptOf.
 * Concept schemes are IRIs typed skos:ConceptScheme, or used as the scheme of
 * skos:inScheme, skos:topConceptOf or skos:hasTopConcept. skos:narrower is
 * read as the inverse of skos:broader, and skos:hasTopConcept as the inverse
 * of skos:topConceptOf, so a file may use either.
 *
 * A link is marked as inferred (with the rule that produced it) only when no
 * asserted triple states it in either direction.
 *
 * @param {function(string): Map<string, Object>[]} select
 * @param {Object} options
 * @param {function(string): string|null} options.labelOf
 * @param {function(string, string, string): string|null} [options.ruleOf] -
 *     the rule that inferred the triple (subject, predicate, object IRIs), or null if it is asserted
 * @returns {{concepts: Set<string>, schemes: Object[], collections: Object[], hierarchy: Object,
 *     broader: Object[], topConcepts: Object[], related: Object[], mappings: Object[], inScheme: Map<string, string[]>}}
 */
export function readSkos(select, { labelOf, ruleOf = () => null }) {
    const iris = (query, name) => select(query).map(r => r.get(name).value);
    const concepts = new Set(iris(`SELECT DISTINCT ?c WHERE {
        { ?c a/rdfs:subClassOf* skos:Concept }
        UNION { ?c skos:broader|skos:narrower|skos:topConceptOf ?x }
        UNION { ?x skos:broader|skos:narrower|skos:hasTopConcept ?c }
        FILTER(isIRI(?c))
    }`, "c"));
    const schemeSet = new Set(iris(`SELECT DISTINCT ?s WHERE {
        { ?s a skos:ConceptScheme }
        UNION { ?x skos:inScheme|skos:topConceptOf ?s }
        UNION { ?s skos:hasTopConcept ?x }
        FILTER(isIRI(?s))
    }`, "s"));
    const collectionSet = new Set(iris(`SELECT DISTINCT ?c WHERE {
        { ?c a skos:Collection } UNION { ?c a skos:OrderedCollection } UNION { ?c skos:member|skos:memberList ?x }
        FILTER(isIRI(?c))
    }`, "c"));
    if (!concepts.size && !schemeSet.size && !collectionSet.size) return null;

    /**
     * Collects links stated with a predicate or its inverse, keeping one per pair.
     *
     * @param {string} forward - predicate IRI, subject → object
     * @param {string|null} inverse - predicate IRI, object → subject
     * @returns {{from: string, to: string, inferredBy: string|null}[]}
     */
    const links = (forward, inverse) => {
        const found = new Map();
        const add = (from, to, rule) => {
            const key = from + " " + to;
            if (!found.has(key)) found.set(key, { from, to, inferredBy: rule });
            else if (!rule) found.get(key).inferredBy = null;
        };
        const rows = select(`SELECT DISTINCT ?s ?p ?o WHERE {
            VALUES ?p { <${forward}> ${inverse ? `<${inverse}>` : ""} } ?s ?p ?o FILTER(isIRI(?s) && isIRI(?o) && ?s != ?o)
        }`);
        for (const r of rows) {
            const s = r.get("s").value, p = r.get("p").value, o = r.get("o").value;
            if (p === forward) add(s, o, ruleOf(s, p, o));
            else add(o, s, ruleOf(s, p, o));
        }
        return [...found.values()];
    };

    const broader = links(SKOS_BROADER, SKOS_NARROWER);
    const topConcepts = links(SKOS_TOP_CONCEPT_OF, SKOS_HAS_TOP_CONCEPT); // concept → scheme
    const hierarchy = buildHierarchy(concepts, broader.map(l => ({ child: l.from, parent: l.to, inferred: !!l.inferredBy })), labelOf);
    for (const c of hierarchy.classes) concepts.add(c);

    // skos:related is symmetric: keep one edge per pair.
    const relatedPairs = new Map();
    for (const l of links(SKOS_RELATED, null)) {
        const [a, b] = [l.from, l.to].sort();
        const key = a + " " + b;
        if (!relatedPairs.has(key)) relatedPairs.set(key, { from: a, to: b, inferredBy: l.inferredBy });
        else if (!l.inferredBy) relatedPairs.get(key).inferredBy = null;
    }

    const mappings = [];
    for (const r of select(`SELECT DISTINCT ?s ?p ?o WHERE { VALUES ?p { ${SKOS_MAPPINGS.map(m => `<${m}>`).join(" ")} } ?s ?p ?o FILTER(isIRI(?s) && isIRI(?o)) }`)) {
        const s = r.get("s").value, p = r.get("p").value, o = r.get("o").value;
        mappings.push({ from: s, to: o, property: p, inferredBy: ruleOf(s, p, o) });
    }

    const inScheme = new Map();
    const addToScheme = (c, s) => {
        if (!inScheme.has(c)) inScheme.set(c, new Set());
        inScheme.get(c).add(s);
    };
    for (const r of select("SELECT DISTINCT ?c ?s WHERE { ?c skos:inScheme ?s FILTER(isIRI(?c) && isIRI(?s)) }")) addToScheme(r.get("c").value, r.get("s").value);
    for (const t of topConcepts) addToScheme(t.from, t.to);

    const byName = hierarchy.byName;
    const titles = new Map();
    for (const r of select(`SELECT ?s ?p ?t WHERE { VALUES ?p { ${TITLE_PREDICATES.map(p => `<${p}>`).join(" ")} } ?s ?p ?t FILTER(isIRI(?s) && isLiteral(?t)) }`)) {
        const s = r.get("s").value;
        if (!schemeSet.has(s)) continue;
        if (!titles.has(s)) titles.set(s, []);
        titles.get(s).push({ rank: TITLE_PREDICATES.indexOf(r.get("p").value), term: r.get("t") });
    }
    const schemes = [...schemeSet].sort(byName).map(iri => {
        const members = [...inScheme].filter(([, s]) => s.has(iri)).map(([c]) => c);
        return {
            iri,
            titles: titles.get(iri) || [],
            topConcepts: topConcepts.filter(t => t.to === iri).map(t => t.from).sort(byName),
            conceptCount: members.length,
        };
    });

    const collections = [...collectionSet].sort(byName).map(iri => {
        const ordered = iris(`SELECT ?m WHERE { <${iri}> skos:memberList/rdf:rest*/rdf:first ?m FILTER(isIRI(?m)) }`, "m");
        const members = ordered.length ? ordered : iris(`SELECT DISTINCT ?m WHERE { <${iri}> skos:member ?m FILTER(isIRI(?m)) }`, "m").sort(byName);
        return { iri, members, ordered: ordered.length > 0 };
    });

    return {
        concepts,
        schemes,
        collections,
        hierarchy,
        broader,
        topConcepts,
        related: [...relatedPairs.values()],
        mappings,
        inScheme: new Map([...inScheme].map(([c, s]) => [c, [...s].sort(byName)])),
    };
}

/**
 * Picks a concept scheme's title in the wanted language: dcterms:title,
 * dc:title, skos:prefLabel or rdfs:label, in that order of preference.
 *
 * @param {Object} scheme - from readSkos()
 * @param {string} language - e.g. "en"; "" for any
 * @returns {string|null}
 */
export function schemeTitle(scheme, language) {
    const sorted = [...scheme.titles].sort((a, b) => a.rank - b.rank);
    const match = sorted.find(t => langMatches(t.term.language, language || "")) || sorted[0];
    return match ? match.term.value : null;
}

/**
 * Builds the per-concept details for Ontology Summary, in depth-first
 * hierarchy order: path, broader and narrower concepts, related concepts,
 * mappings, schemes, descriptions, notations, alternative labels and notes.
 *
 * @param {Object} options
 * @param {function(string): Map<string, Object>[]} options.select
 * @param {Object} options.skos - from readSkos()
 * @param {function(string): string} options.short - IRI shortener
 * @param {function(string): string|null} options.labelOf
 * @param {Map<string, string[]>} options.descriptions - from readDescriptions()
 * @param {string} options.language - e.g. "en"; "" for all
 * @returns {Object[]}
 */
export function buildConceptDetails({ select, skos, short, labelOf, descriptions, language }) {
    const notes = new Map();
    const keys = new Map(CONCEPT_NOTES);
    const values = CONCEPT_NOTES.map(([p]) => `<${p}>`).join(" ");
    for (const r of select(`SELECT ?c ?p ?v WHERE { VALUES ?p { ${values} } ?c ?p ?v FILTER(isIRI(?c) && isLiteral(?v)) }`)) {
        const c = r.get("c").value, v = r.get("v"), key = keys.get(r.get("p").value);
        if (!skos.concepts.has(c)) continue;
        // Notations are codes, usually typed rather than language-tagged: keep them all.
        if (key !== "notations" && !langMatches(v.language, language)) continue;
        if (!notes.has(c)) notes.set(c, {});
        const entry = notes.get(c);
        (entry[key] = entry[key] || []).push(v.value.trim());
    }

    const relatedOf = new Map();
    const addRelated = (a, b) => {
        if (!relatedOf.has(a)) relatedOf.set(a, new Set());
        relatedOf.get(a).add(b);
    };
    for (const l of skos.related) {
        addRelated(l.from, l.to);
        addRelated(l.to, l.from);
    }
    const mappingsOf = new Map();
    for (const m of skos.mappings) {
        if (!mappingsOf.has(m.from)) mappingsOf.set(m.from, []);
        mappingsOf.get(m.from).push({ property: short(m.property), target: short(m.to) });
    }

    const { parents, children, roots, byName } = skos.hierarchy;
    const order = [];
    const visited = new Set();
    const visit = (iri, depth, path) => {
        if (visited.has(iri)) return;
        visited.add(iri);
        order.push({ iri, depth, path: [...path, iri] });
        for (const child of children.get(iri) || []) visit(child, depth + 1, [...path, iri]);
    };
    roots.forEach(r => visit(r, 0, []));

    const unique = list => [...new Set(list)].filter(Boolean);
    return order.map(({ iri, depth, path }) => {
        const n = notes.get(iri) || {};
        const inferred = [...(parents.get(iri) || [])].filter(p => skos.hierarchy.inferredLinks.has(iri + " " + p)).sort(byName).map(short);
        return {
            iri,
            name: short(iri),
            label: labelOf(iri),
            depth,
            path: path.map(short),
            broader: [...(parents.get(iri) || [])].sort(byName).map(short),
            ...(inferred.length ? { inferredBroader: inferred } : {}),
            narrower: (children.get(iri) || []).map(short),
            related: [...(relatedOf.get(iri) || [])].sort(byName).map(short),
            mappings: (mappingsOf.get(iri) || []).sort((a, b) => a.property.localeCompare(b.property) || a.target.localeCompare(b.target)),
            inScheme: (skos.inScheme.get(iri) || []).map(short),
            descriptions: descriptions.get(iri) || [],
            notations: unique(n.notations || []).sort(),
            altLabels: unique(n.altLabels || []).sort(),
            scopeNotes: unique(n.scopeNotes || []),
            examples: unique(n.examples || []),
            notes: unique([...(n.notes || []), ...(n.historyNotes || []), ...(n.editorialNotes || []), ...(n.changeNotes || [])]),
        };
    });
}
