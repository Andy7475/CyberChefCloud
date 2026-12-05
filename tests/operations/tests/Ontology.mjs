/**
 * Ontology / RDF operation tests (Convert RDF Format, SPARQL Query, Ontology Summary).
 *
 * @author CyberChefCloud
 * @copyright Crown Copyright 2026
 * @license Apache-2.0
 */
import TestRegister from "../../lib/TestRegister.mjs";

const PIZZA_TTL = `@prefix : <http://example.org/pizza#> .
@prefix owl: <http://www.w3.org/2002/07/owl#> .
@prefix rdfs: <http://www.w3.org/2000/01/rdf-schema#> .

<http://example.org/pizza> a owl:Ontology ;
    rdfs:label "Pizza ontology" ;
    owl:versionIRI <http://example.org/pizza/1.0> .

:Food a owl:Class .
:Pizza a owl:Class ; rdfs:subClassOf :Food ; rdfs:label "Pizza, Italian"@en .
:Mozzarella a owl:Class ; rdfs:subClassOf :Food .
:Margherita a owl:Class ;
    rdfs:subClassOf :Pizza , [ a owl:Restriction ; owl:onProperty :hasTopping ; owl:someValuesFrom :Mozzarella ] .
:hasTopping a owl:ObjectProperty ; rdfs:domain :Pizza ; rdfs:range :Food .
`;

const ANNOTATED_TTL = `@prefix : <http://example.org/a#> .
@prefix owl: <http://www.w3.org/2002/07/owl#> .
@prefix rdfs: <http://www.w3.org/2000/01/rdf-schema#> .
@prefix skos: <http://www.w3.org/2004/02/skos/core#> .

:Food a owl:Class .
:Cheese a owl:Class ; rdfs:subClassOf :Food ;
    rdfs:comment "A dairy product."@en , "Un produit laitier."@fr ;
    skos:altLabel "Fromage-free" ;
    skos:example "Cheddar" ;
    rdfs:seeAlso <https://en.wikipedia.org/wiki/Cheese> ;
    owl:deprecated true .
:madeFrom a owl:ObjectProperty ; rdfs:domain :Cheese ; rdfs:range :Food ;
    rdfs:comment "What the food is made from." .
`;

const ABOX_TTL = `@prefix : <http://example.org/org#> .
@prefix owl: <http://www.w3.org/2002/07/owl#> .
@prefix rdfs: <http://www.w3.org/2000/01/rdf-schema#> .

:Person a owl:Class .
:Employee a owl:Class ; rdfs:subClassOf :Person .
:Company a owl:Class .
:worksFor a owl:ObjectProperty ; rdfs:domain :Employee ; rdfs:range :Company .
:Local a owl:Class ; rdfs:subClassOf [ a owl:Restriction ; owl:onProperty :worksFor ; owl:hasValue :acme ] .

:alice a owl:NamedIndividual, :Employee ; :worksFor :acme ; :age 34 .
:acme a :Company ; :address [ :city "Leeds" ] .
:bob :knows :alice .
`;

const PIZZA_RDFXML = `<?xml version="1.0" encoding="utf-8"?>
<rdf:RDF
    xmlns="http://example.org/pizza#"
    xmlns:owl="http://www.w3.org/2002/07/owl#"
    xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#"
    xmlns:rdfs="http://www.w3.org/2000/01/rdf-schema#"
    xmlns:xsd="http://www.w3.org/2001/XMLSchema#">
    <owl:Ontology rdf:about="http://example.org/pizza">
        <owl:versionIRI rdf:resource="http://example.org/pizza/1.0"/>
        <rdfs:label>Pizza ontology</rdfs:label>
    </owl:Ontology>
    <owl:Class rdf:about="http://example.org/pizza#Food"/>
    <owl:ObjectProperty rdf:about="http://example.org/pizza#hasTopping">
        <rdfs:domain rdf:resource="http://example.org/pizza#Pizza"/>
        <rdfs:range rdf:resource="http://example.org/pizza#Food"/>
    </owl:ObjectProperty>
    <owl:Class rdf:about="http://example.org/pizza#Margherita">
        <rdfs:subClassOf rdf:resource="http://example.org/pizza#Pizza"/>
        <rdfs:subClassOf>
            <owl:Restriction>
                <owl:onProperty rdf:resource="http://example.org/pizza#hasTopping"/>
                <owl:someValuesFrom rdf:resource="http://example.org/pizza#Mozzarella"/>
            </owl:Restriction>
        </rdfs:subClassOf>
    </owl:Class>
    <owl:Class rdf:about="http://example.org/pizza#Mozzarella">
        <rdfs:subClassOf rdf:resource="http://example.org/pizza#Food"/>
    </owl:Class>
    <owl:Class rdf:about="http://example.org/pizza#Pizza">
        <rdfs:label xml:lang="en">Pizza, Italian</rdfs:label>
        <rdfs:subClassOf rdf:resource="http://example.org/pizza#Food"/>
    </owl:Class>
</rdf:RDF>
`;

const PIZZA_PRETTY_TTL = `@prefix : <http://example.org/pizza#>.
@prefix owl: <http://www.w3.org/2002/07/owl#>.
@prefix rdfs: <http://www.w3.org/2000/01/rdf-schema#>.

<http://example.org/pizza> a owl:Ontology;
  rdfs:label "Pizza ontology";
  owl:versionIRI <http://example.org/pizza/1.0>.

:Food a owl:Class.

:hasTopping a owl:ObjectProperty;
  rdfs:domain :Pizza;
  rdfs:range :Food.

:Margherita a owl:Class;
  rdfs:subClassOf
    :Pizza, [ a owl:Restriction;
      owl:onProperty :hasTopping;
      owl:someValuesFrom :Mozzarella
    ].

:Mozzarella a owl:Class;
  rdfs:subClassOf :Food.

:Pizza a owl:Class;
  rdfs:label "Pizza, Italian"@en;
  rdfs:subClassOf :Food.
`;

const VEHICLES_TTL = `@prefix : <http://example.org/v#> .
@prefix owl: <http://www.w3.org/2002/07/owl#> .
@prefix rdfs: <http://www.w3.org/2000/01/rdf-schema#> .
@prefix skos: <http://www.w3.org/2004/02/skos/core#> .
@prefix xsd: <http://www.w3.org/2001/XMLSchema#> .

<http://example.org/v> a owl:Ontology ; rdfs:label "Vehicles" ; rdfs:comment "A small vehicle ontology."@en , "Une petite ontologie."@fr .

:Vehicle a owl:Class ; rdfs:comment "Anything that transports people or goods."@en , "Tout ce qui transporte."@fr .
:Car a owl:Class ; rdfs:subClassOf :Vehicle , [ a owl:Restriction ; owl:onProperty :hasWheel ; owl:minQualifiedCardinality "4"^^xsd:nonNegativeInteger ; owl:onClass :Wheel ] ;
    skos:definition "A road vehicle with four wheels."@en .
:ElectricCar a owl:Class ; rdfs:subClassOf :Car ; owl:equivalentClass [ owl:intersectionOf ( :Car [ a owl:Restriction ; owl:onProperty :poweredBy ; owl:someValuesFrom :Battery ] ) ] .
:Boat a owl:Class ; rdfs:subClassOf :Vehicle .
:Wheel a owl:Class .
:Battery a owl:Class .
:Person a owl:Class .

:hasOwner a owl:ObjectProperty ; rdfs:domain :Vehicle ; rdfs:range :Person ; rdfs:comment "Who owns the vehicle."@en .
:hasWheel a owl:ObjectProperty ; rdfs:domain :Car ; rdfs:range :Wheel .
:hasPrimaryOwner a owl:ObjectProperty ; rdfs:subPropertyOf :hasOwner .
:hullLength a owl:DatatypeProperty ; rdfs:domain [ owl:unionOf ( :Boat :Wheel ) ] ; rdfs:range xsd:decimal .
:chargeLevel a owl:DatatypeProperty ; rdfs:domain :Car , :Battery ; rdfs:range xsd:decimal .
:poweredBy a owl:ObjectProperty ; rdfs:domain :ElectricCar ; rdfs:range [ owl:unionOf ( :Battery :Person ) ] .
:note a owl:AnnotationProperty ; rdfs:comment "Free-text note."@en .
:colour a owl:DatatypeProperty ; rdfs:domain owl:Thing ; rdfs:range xsd:string .
`;

const SKOS_TTL = `@prefix skos: <http://www.w3.org/2004/02/skos/core#> .
@prefix dct: <http://purl.org/dc/terms/> .
@prefix : <http://example.org/animals/> .

:scheme a skos:ConceptScheme ; dct:title "Animals"@en ; dct:description "A small thesaurus."@en ;
    skos:hasTopConcept :animal .
:animal a skos:Concept ; skos:prefLabel "Animal"@en ; skos:inScheme :scheme .
:mammal a skos:Concept ; skos:prefLabel "Mammal"@en ; skos:broader :animal ; skos:inScheme :scheme ;
    skos:notation "A.1" ; skos:altLabel "Mammalian"@en ; skos:definition "Feeds its young with milk."@en .
:bird a skos:Concept ; skos:prefLabel "Bird"@en ; skos:inScheme :scheme .
:animal skos:narrower :bird .
:dog a skos:Concept ; skos:prefLabel "Dog"@en ; skos:broader :mammal ; skos:inScheme :scheme ;
    skos:related :wolf ; skos:exactMatch <http://www.wikidata.org/entity/Q144> .
:wolf a skos:Concept ; skos:prefLabel "Wolf"@en ; skos:broader :mammal ; skos:inScheme :scheme ; skos:related :dog .
:pets a skos:Collection ; skos:prefLabel "Pets"@en ; skos:member :dog , :bird .
:doc1 dct:subject :dog .
`;

const DEFAULT_QUERY = "SELECT ?class ?label WHERE {\n  ?class a owl:Class .\n  OPTIONAL { ?class rdfs:label ?label }\n}\nORDER BY ?class\nLIMIT 100";

/**
 * Builds a SPARQL Query recipe step.
 *
 * @param {string} query
 * @param {string} outputFormat
 * @param {string} rdfFormat
 * @returns {Object}
 */
function sparql(query, outputFormat = "CSV", rdfFormat = "Turtle") {
    return { op: "SPARQL Query", args: [query, "Auto", outputFormat, true, rdfFormat, "", ""] };
}

TestRegister.addTests([
    {
        name: "Convert RDF Format: Turtle to RDF/XML",
        input: PIZZA_TTL,
        expectedOutput: PIZZA_RDFXML,
        recipeConfig: [{ op: "Convert RDF Format", args: ["Auto", "RDF/XML", "", true, ""] }],
    },
    {
        name: "Convert RDF Format: RDF/XML back to pretty Turtle",
        input: PIZZA_TTL,
        expectedOutput: PIZZA_PRETTY_TTL,
        recipeConfig: [
            { op: "Convert RDF Format", args: ["Auto", "RDF/XML", "", true, ""] },
            { op: "Convert RDF Format", args: ["Auto", "Turtle", "", true, ""] },
        ],
    },
    {
        name: "Convert RDF Format: round trip through every format keeps all triples",
        input: PIZZA_TTL,
        // N-Triples carries no prefix declarations, so the ':' names come back as full IRIs.
        expectedOutput: PIZZA_PRETTY_TTL.replace("@prefix : <http://example.org/pizza#>.\n", "")
            .replace(/(^|[\s(,]):(\w+)/gm, "$1<http://example.org/pizza#$2>"),
        recipeConfig: ["N-Triples", "N-Quads", "TriG", "N3", "RDF/XML", "Turtle"]
            .map(f => ({ op: "Convert RDF Format", args: ["Auto", f, "", true, ""] })),
    },
    {
        name: "Convert RDF Format: JSON-LD output names the default namespace and keeps all triples",
        input: PIZZA_TTL,
        expectedMatch: /^@prefix owl: <http:\/\/www\.w3\.org\/2002\/07\/owl#>\.\n@prefix pizza: <http:\/\/example\.org\/pizza#>\.\n[\s\S]*\npizza:Margherita a owl:Class;\n {2}rdfs:subClassOf\n {4}pizza:Pizza, \[ a owl:Restriction;/,
        recipeConfig: [
            { op: "Convert RDF Format", args: ["Auto", "JSON-LD", "", true, ""] },
            { op: "Convert RDF Format", args: ["Auto", "Turtle", "", true, ""] },
        ],
    },
    {
        name: "Convert RDF Format: without prefixes writes full IRIs",
        input: PIZZA_TTL,
        expectedMatch: /^<http:\/\/example\.org\/pizza> a <http:\/\/www\.w3\.org\/2002\/07\/owl#Ontology> ;/,
        recipeConfig: [{ op: "Convert RDF Format", args: ["Auto", "Turtle", "", false, ""] }],
    },
    {
        name: "Convert RDF Format: N-Triples detected and converted to Turtle",
        input: "<http://example.org/a> <http://www.w3.org/2000/01/rdf-schema#label> \"A\" .\n<http://example.org/a> <http://www.w3.org/1999/02/22-rdf-syntax-ns#type> <http://www.w3.org/2002/07/owl#Class> .\n",
        expectedOutput: "@prefix owl: <http://www.w3.org/2002/07/owl#>.\n@prefix rdfs: <http://www.w3.org/2000/01/rdf-schema#>.\n\n<http://example.org/a> a owl:Class;\n  rdfs:label \"A\".\n",
        recipeConfig: [{ op: "Convert RDF Format", args: ["Auto", "Turtle", "", true, ""] }],
    },
    {
        name: "Convert RDF Format: JSON-LD context prefixes are kept",
        input: JSON.stringify({
            "@context": { "ex": "http://example.org/", "rdfs": "http://www.w3.org/2000/01/rdf-schema#" },
            "@id": "ex:thing",
            "rdfs:label": "Thing",
        }),
        expectedOutput: "@prefix ex: <http://example.org/>.\n@prefix rdfs: <http://www.w3.org/2000/01/rdf-schema#>.\n\nex:thing\n  rdfs:label \"Thing\".\n",
        recipeConfig: [{ op: "Convert RDF Format", args: ["Auto", "Turtle", "", true, ""] }],
    },
    {
        name: "Convert RDF Format: TriG named graph to N-Quads",
        input: "@prefix ex: <http://example.org/> .\nex:g1 { ex:a ex:p ex:b . }\n",
        expectedOutput: "<http://example.org/a> <http://example.org/p> <http://example.org/b> <http://example.org/g1> .\n",
        recipeConfig: [{ op: "Convert RDF Format", args: ["Auto", "N-Quads", "", true, ""] }],
    },
    {
        name: "Convert RDF Format: named graphs are merged for Turtle output",
        input: "@prefix ex: <http://example.org/> .\nex:g1 { ex:a ex:p ex:b . }\nex:c ex:p ex:d .\n",
        expectedOutput: "@prefix ex: <http://example.org/>.\n\nex:a\n  ex:p ex:b.\n\nex:c\n  ex:p ex:d.\n",
        recipeConfig: [{ op: "Convert RDF Format", args: ["Auto", "Turtle", "", true, ""] }],
    },
    {
        name: "Convert RDF Format: relative IRIs resolved with Base IRI",
        input: "<a> <http://www.w3.org/2000/01/rdf-schema#label> \"A\" .",
        expectedOutput: "<http://example.org/a> <http://www.w3.org/2000/01/rdf-schema#label> \"A\" .\n",
        recipeConfig: [{ op: "Convert RDF Format", args: ["Auto", "N-Triples", "http://example.org/", true, ""] }],
    },
    {
        name: "Convert RDF Format: relative datatype IRI resolves against the default base",
        input: "@prefix : <http://example.org/s#> .\n@prefix rdfs: <http://www.w3.org/2000/01/rdf-schema#> .\n:\n    rdfs:comment \"\"\"**md**\"\"\"^^<text/markdown> ;\n    .\n",
        expectedOutput: "<http://example.org/s#> <http://www.w3.org/2000/01/rdf-schema#comment> \"**md**\"^^<http://example.org/text/markdown> .\n",
        recipeConfig: [{ op: "Convert RDF Format", args: ["Auto", "N-Triples", "", true, ""] }],
    },
    {
        name: "Convert RDF Format: @base in the document overrides the default base",
        input: "@base <http://other.org/> .\n<a> <http://www.w3.org/2000/01/rdf-schema#label> \"A\" .",
        expectedOutput: "<http://other.org/a> <http://www.w3.org/2000/01/rdf-schema#label> \"A\" .\n",
        recipeConfig: [{ op: "Convert RDF Format", args: ["Auto", "N-Triples", "", true, ""] }],
    },
    {
        name: "Ontology Summary: ontology with relative datatype IRIs loads without a Base IRI argument",
        input: "@prefix owl: <http://www.w3.org/2002/07/owl#> .\n@prefix rdfs: <http://www.w3.org/2000/01/rdf-schema#> .\n@prefix : <http://example.org/s#> .\n" +
            ":\n    a owl:Ontology;\n    rdfs:label \"S\"@en;\n    rdfs:comment \"\"\"A \u00e2\u20ac\u02dcquoted\u00e2\u20ac\u2122 note\"\"\"^^<text/markdown> ;\n    .\n" +
            ":Need\n    a owl:Class, rdfs:Class;\n    rdfs:label \"Need\"@en;\n    rdfs:comment \"\"\"An unmet requirement.\"\"\"^^<text/markdown> ;\n    .\n",
        expectedMatch: /:Need/,
        recipeConfig: [{ op: "Ontology Summary", args: ["Auto", "Text report", false, 10, true, "en", ""] }],
    },
    {
        name: "Convert RDF Format: blank node cycle is not lost in Turtle",
        input: "@prefix ex: <http://example.org/> .\n_:a ex:next _:b .\n_:b ex:next _:a .\n",
        expectedMatch: /(_:b\d+)\n {2}ex:next \[\n {6}ex:next \1\n {4}\]\./,
        recipeConfig: [{ op: "Convert RDF Format", args: ["Auto", "Turtle", "", true, ""] }],
    },
    {
        name: "Convert RDF Format: list inside a nested restriction stays pretty",
        input: "@prefix : <http://example.org/p#> .\n@prefix owl: <http://www.w3.org/2002/07/owl#> .\n@prefix rdfs: <http://www.w3.org/2000/01/rdf-schema#> .\n" +
            ":American rdfs:subClassOf [ a owl:Restriction ; owl:onProperty :hasTopping ; owl:allValuesFrom [ a owl:Class ; owl:unionOf ( :A :B ) ] ] .\n",
        expectedOutput: "@prefix : <http://example.org/p#>.\n@prefix owl: <http://www.w3.org/2002/07/owl#>.\n@prefix rdfs: <http://www.w3.org/2000/01/rdf-schema#>.\n\n" +
            ":American\n  rdfs:subClassOf [ a owl:Restriction;\n      owl:allValuesFrom [ a owl:Class;\n          owl:unionOf (:A :B)\n        ];\n      owl:onProperty :hasTopping\n    ].\n",
        recipeConfig: [{ op: "Convert RDF Format", args: ["Auto", "Turtle", "", true, ""] }],
    },
    {
        name: "Convert RDF Format: RDF/XML list written as parseType Collection",
        input: "@prefix ex: <http://example.org/> .\n@prefix owl: <http://www.w3.org/2002/07/owl#> .\nex:U owl:unionOf ( ex:A ex:B ) .\n",
        expectedMatch: /<owl:unionOf rdf:parseType="Collection">\n {12}<rdf:Description rdf:about="http:\/\/example\.org\/A"\/>\n {12}<rdf:Description rdf:about="http:\/\/example\.org\/B"\/>\n {8}<\/owl:unionOf>/,
        recipeConfig: [{ op: "Convert RDF Format", args: ["Auto", "RDF/XML", "", true, ""] }],
    },
    {
        name: "Convert RDF Format: prefixes restored from the original file via Register",
        input: PIZZA_TTL,
        expectedOutput: PIZZA_PRETTY_TTL,
        recipeConfig: [
            { op: "Register", args: ["([\\s\\S]*)", true, false, false] },
            { op: "Convert RDF Format", args: ["Auto", "N-Triples", "", true, ""] },
            { op: "Convert RDF Format", args: ["Auto", "Turtle", "", true, "$R0"] },
        ],
    },
    {
        name: "SPARQL Query: additional prefixes shorten IRIs from N-Triples input",
        input: "<http://example.org/pizza#Pizza> <http://www.w3.org/1999/02/22-rdf-syntax-ns#type> <http://www.w3.org/2002/07/owl#Class> .\n",
        expectedOutput: "c\npizza:Pizza",
        recipeConfig: [
            { op: "SPARQL Query", args: ["SELECT ?c WHERE { ?c a owl:Class }", "Auto", "CSV", true, "Turtle", "", "PREFIX pizza: <http://example.org/pizza#>"] },
        ],
    },
    {
        name: "Convert RDF Format: Manchester syntax is rejected with a clear error",
        input: "Prefix: : <http://example.org/>\nOntology: <http://example.org/o>\nClass: Pizza\n",
        expectedOutput: "The input looks like OWL Manchester Syntax, which is not an RDF serialisation. Only RDF serialisations (Turtle, RDF/XML, JSON-LD, N-Triples, N-Quads, TriG, N3) are supported. Convert the file to RDF/XML or Turtle first, e.g. with Protégé ('Save as') or ROBOT ('robot convert').",
        recipeConfig: [{ op: "Convert RDF Format", args: ["Auto", "Turtle", "", true, ""] }],
    },
    {
        name: "Convert RDF Format: OWL/XML is rejected with a clear error",
        input: "<?xml version=\"1.0\"?>\n<Ontology xmlns=\"http://www.w3.org/2002/07/owl#\" ontologyIRI=\"http://example.org/o\">\n  <Declaration><Class IRI=\"#Pizza\"/></Declaration>\n</Ontology>\n",
        expectedOutput: "The input looks like OWL/XML, which is not an RDF serialisation. Only RDF serialisations (Turtle, RDF/XML, JSON-LD, N-Triples, N-Quads, TriG, N3) are supported. Convert the file to RDF/XML or Turtle first, e.g. with Protégé ('Save as') or ROBOT ('robot convert').",
        recipeConfig: [{ op: "Convert RDF Format", args: ["Auto", "Turtle", "", true, ""] }],
    },
    {
        name: "SPARQL Query: SELECT as CSV with prefixes added automatically",
        input: PIZZA_TTL,
        expectedOutput: "class,label\n:Food,\n:Margherita,\n:Mozzarella,\n:Pizza,\"Pizza, Italian\"",
        recipeConfig: [sparql(DEFAULT_QUERY)],
    },
    {
        name: "SPARQL Query: SELECT as TSV with full IRIs",
        input: PIZZA_TTL,
        expectedOutput: "c\nhttp://example.org/pizza#Mozzarella\nhttp://example.org/pizza#Pizza",
        recipeConfig: [{ op: "SPARQL Query", args: ["SELECT ?c WHERE { ?c rdfs:subClassOf :Food } ORDER BY ?c", "Auto", "TSV", false, "Turtle", "", ""] }],
    },
    {
        name: "SPARQL Query: SELECT results rendered with To Table",
        input: PIZZA_TTL,
        expectedOutput: `+-------------+----------------+
| class       | label          |
+-------------+----------------+
| :Food       |                |
| :Margherita |                |
| :Mozzarella |                |
| :Pizza      | Pizza, Italian |
+-------------+----------------+
`,
        recipeConfig: [
            sparql(DEFAULT_QUERY),
            { op: "To Table", args: [",", "\\r\\n", true, "ASCII"] },
        ],
    },
    {
        name: "SPARQL Query: SELECT as SPARQL JSON",
        input: PIZZA_TTL,
        expectedMatch: /"head": \{\s+"vars": \[\s+"class",\s+"label"\s+\]/,
        recipeConfig: [sparql(DEFAULT_QUERY, "JSON")],
    },
    {
        name: "SPARQL Query: ASK with property path",
        input: PIZZA_TTL,
        expectedOutput: "true",
        recipeConfig: [sparql("ASK { :Margherita rdfs:subClassOf+ :Food }")],
    },
    {
        name: "SPARQL Query: CONSTRUCT returns Turtle",
        input: PIZZA_TTL,
        expectedOutput: "@prefix : <http://example.org/pizza#>.\n@prefix rdfs: <http://www.w3.org/2000/01/rdf-schema#>.\n\n<http://example.org/pizza>\n  rdfs:label \"Pizza ontology\".\n\n:Pizza\n  rdfs:label \"Pizza, Italian\"@en.\n",
        recipeConfig: [sparql("CONSTRUCT { ?c rdfs:label ?l } WHERE { ?c rdfs:label ?l }", "RDF")],
    },
    {
        name: "SPARQL Query: CONSTRUCT with a table output format is rejected",
        input: PIZZA_TTL,
        expectedOutput: "This query returns RDF (CONSTRUCT or DESCRIBE), so set Output format to RDF instead of CSV.",
        recipeConfig: [sparql("CONSTRUCT { ?c rdfs:label ?l } WHERE { ?c rdfs:label ?l }")],
    },
    {
        name: "SPARQL Query: RDF output format needs a CONSTRUCT or DESCRIBE query",
        input: PIZZA_TTL,
        expectedOutput: "RDF output needs a CONSTRUCT or DESCRIBE query. For SELECT or ASK, choose CSV, TSV, JSON or XML.",
        recipeConfig: [sparql(DEFAULT_QUERY, "RDF")],
    },
    {
        name: "Ontology Graph: classes and properties view",
        input: PIZZA_TTL,
        expectedMatch: /4 nodes, 5 edges\.[\s\S]*"from":"http:\/\/example\.org\/pizza#Margherita","to":"http:\/\/example\.org\/pizza#Mozzarella","label":":hasTopping \(some\)","dashes":true/,
        recipeConfig: [{ op: "Ontology Graph", args: ["Auto", "Classes and properties", 200, "Label, else prefixed name", "Force-directed", ""] }],
    },
    {
        name: "Ontology Graph: class hierarchy view has only subclass edges",
        input: PIZZA_TTL,
        expectedMatch: /4 nodes, 3 edges\./,
        recipeConfig: [{ op: "Ontology Graph", args: ["Auto", "Class hierarchy", 200, "Prefixed name", "Hierarchical", ""] }],
    },
    {
        name: "Ontology Graph: max nodes limits the drawing",
        input: PIZZA_TTL,
        expectedMatch: /Showing 3 of 8 nodes and \d+ of 9 edges \(limited by &#x27;Max nodes&#x27;\)\./,
        recipeConfig: [{ op: "Ontology Graph", args: ["Auto", "All triples", 3, "Prefixed name", "Force-directed", ""] }],
    },
    {
        name: "Ontology Graph: labels cannot break out of the script element",
        input: "<http://example.org/x> <http://www.w3.org/2000/01/rdf-schema#label> \"</script><img src=x onerror=alert(1)>\" ; a <http://www.w3.org/2002/07/owl#Class> .",
        unexpectedMatch: /<img src=x/,
        recipeConfig: [{ op: "Ontology Graph", args: ["Auto", "Class hierarchy", 200, "Label, else prefixed name", "Force-directed", ""] }],
    },
    {
        name: "Ontology Graph: tooltips show annotations in the chosen language",
        input: ANNOTATED_TTL,
        expectedMatch: /"id":"http:\/\/example\.org\/a#Cheese","label":":Cheese","title":"http:\/\/example\.org\/a#Cheese\\n\\nDeprecated\\n\\nA dairy product\.\\n\\nAlso known as: Fromage-free\\nExample: Cheddar\\nSee also: https:\/\/en\.wikipedia\.org\/wiki\/Cheese"/,
        recipeConfig: [
            { op: "Ontology Graph", args: ["Auto", "Classes and properties", 200, "Prefixed name", "Force-directed", "", "en"] },
            { op: "JSON Minify", args: [] },
        ],
    },
    {
        name: "Ontology Graph: property edges have annotated tooltips",
        input: ANNOTATED_TTL,
        expectedMatch: /"label":":madeFrom","title":":madeFrom\\nhttp:\/\/example\.org\/a#madeFrom\\n\\nWhat the food is made from\."/,
        recipeConfig: [
            { op: "Ontology Graph", args: ["Auto", "Classes and properties", 200, "Prefixed name", "Force-directed", "", "en"] },
            { op: "JSON Minify", args: [] },
        ],
    },
    {
        name: "Ontology Graph: language filter excludes other languages from tooltips",
        input: ANNOTATED_TTL,
        unexpectedMatch: /Un produit laitier/,
        recipeConfig: [
            { op: "Ontology Graph", args: ["Auto", "All triples", 200, "Prefixed name", "Force-directed", "", "en"] },
            { op: "JSON Minify", args: [] },
        ],
    },
    {
        name: "Ontology Graph: empty language shows all descriptions",
        input: ANNOTATED_TTL,
        expectedMatch: /A dairy product\.\\n\\nUn produit laitier\./,
        recipeConfig: [
            { op: "Ontology Graph", args: ["Auto", "Class hierarchy", 200, "Prefixed name", "Force-directed", "", ""] },
            { op: "JSON Minify", args: [] },
        ],
    },
    {
        name: "Ontology Graph: drawing includes the search box",
        input: PIZZA_TTL,
        expectedMatch: /id="ontologyGraphSearch"/,
        recipeConfig: [{ op: "Ontology Graph", args: ["Auto", "Class hierarchy", 200, "Prefixed name", "Force-directed", "", "en"] }],
    },
    {
        name: "Ontology Graph: outputs graph JSON when not the last operation",
        input: PIZZA_TTL,
        expectedMatch: /^\{"truncated":false,"totalNodes":4,"totalEdges":3,"nodes":\[/,
        recipeConfig: [
            { op: "Ontology Graph", args: ["Auto", "Class hierarchy", 200, "Prefixed name", "Force-directed", ""] },
            { op: "JSON Minify", args: [] },
        ],
    },
    {
        name: "Ontology Graph: class views show individuals, their classes and assertions by default",
        input: ABOX_TTL,
        expectedMatch: /"id":"http:\/\/example\.org\/org#alice","label":":alice","title":"http:\/\/example\.org\/org#alice\\n\\n[^"]*:age: 34[^"]*","group":"individual"[\s\S]*"from":"http:\/\/example\.org\/org#alice","to":"http:\/\/example\.org\/org#acme","label":":worksFor"[\s\S]*"from":"http:\/\/example\.org\/org#alice","to":"http:\/\/example\.org\/org#Employee","label":"a"/,
        recipeConfig: [
            { op: "Ontology Graph", args: ["Auto", "Classes and properties", 200, "Prefixed name", "Force-directed", "", "en", "TBox and ABox"] },
            { op: "JSON Minify", args: [] },
        ],
    },
    {
        name: "Ontology Graph: class hierarchy with the ABox has type edges but no assertions",
        input: ABOX_TTL,
        expectedMatch: /^\{"truncated":false,"totalNodes":6,"totalEdges":3,(?![\s\S]*:worksFor)/,
        recipeConfig: [
            { op: "Ontology Graph", args: ["Auto", "Class hierarchy", 200, "Prefixed name", "Force-directed", "", "en", "TBox and ABox"] },
            { op: "JSON Minify", args: [] },
        ],
    },
    {
        name: "Ontology Graph: TBox only leaves out individuals",
        input: ABOX_TTL,
        unexpectedMatch: /"group":"individual"/,
        recipeConfig: [
            { op: "Ontology Graph", args: ["Auto", "Classes and properties", 200, "Prefixed name", "Force-directed", "", "en", "TBox only"] },
            { op: "JSON Minify", args: [] },
        ],
    },
    {
        name: "Ontology Graph: ABox only in all triples leaves out schema triples",
        input: ABOX_TTL,
        expectedMatch: /^\{"truncated":false,"totalNodes":6,"totalEdges":5,(?![\s\S]*rdfs:(domain|subClassOf))/,
        recipeConfig: [
            { op: "Ontology Graph", args: ["Auto", "All triples", 200, "Prefixed name", "Force-directed", "", "en", "ABox only"] },
            { op: "JSON Minify", args: [] },
        ],
    },
    {
        name: "Ontology Graph: restriction blank nodes stay in the TBox",
        input: ABOX_TTL,
        expectedMatch: /"label":"owl:hasValue"/,
        recipeConfig: [
            { op: "Ontology Graph", args: ["Auto", "All triples", 200, "Prefixed name", "Force-directed", "", "en", "TBox only"] },
            { op: "JSON Minify", args: [] },
        ],
    },
    {
        name: "Ontology Summary: class details list own and inherited properties in hierarchy order",
        input: VEHICLES_TTL,
        expectedMatch: /\n {6}:ElectricCar\n {8}Subclass of: {3}:Car\n {8}Equivalent to: :Car and \(:poweredBy some :Battery\)\n {8}Properties:\n {10}:poweredBy\n {12}- :ElectricCar — :poweredBy → :Battery or :Person\n {12}- Property type: object\n {10}:hasWheel\n {12}- :ElectricCar — :hasWheel → :Wheel\n {12}- Property type: object\n {12}- Inherited from: :Car\n {10}:hasOwner\n {12}Who owns the vehicle\.\n {12}- :ElectricCar — :hasOwner → :Person\n {12}- Property type: object\n {12}- Inherited from: :Vehicle\n {10}:hasPrimaryOwner\n {12}- :ElectricCar — :hasPrimaryOwner → :Person \(via :hasOwner\)\n {12}- Property type: object\n {12}- Inherited from: :Vehicle\n {12}- Domain via: :hasOwner\n {8}Restrictions:\n {10}:hasWheel min 4 :Wheel {2}\(from :Car\)\n/,
        recipeConfig: [{ op: "Ontology Summary", args: ["Auto", "Text report", false, 10, true, "en", ""] }],
    },
    {
        name: "Ontology Summary: class details list subclasses as a tree",
        input: VEHICLES_TTL,
        expectedMatch: /\n {2}:Vehicle\n {4}Description: {3}Anything that transports people or goods\.\n {4}Subclasses \(2 direct, 3 in total\):\n {6}:Boat\n {6}:Car\n {8}:ElectricCar\n/,
        recipeConfig: [{ op: "Ontology Summary", args: ["Auto", "Text report", false, 10, true, "en", ""] }],
    },
    {
        name: "Ontology Summary: Markdown subclass tree links to class sections",
        input: VEHICLES_TTL,
        expectedMatch: /\*\*Subclasses\*\* \(2 direct, 3 in total\)\n\n- \[`:Boat`\]\(#boat\)\n- \[`:Car`\]\(#car\)\n {2}- \[`:ElectricCar`\]\(#electriccar\)\n/,
        recipeConfig: [{ op: "Ontology Summary", args: ["Auto", "Markdown", true, 10, true, "en", ""] }],
    },
    {
        name: "Ontology Summary: Markdown property label appears after the name and in the example statement",
        input: "@prefix : <http://example.org/l#> .\n@prefix owl: <http://www.w3.org/2002/07/owl#> .\n@prefix rdfs: <http://www.w3.org/2000/01/rdf-schema#> .\n" +
            ":Thing a owl:Class .\n:State a owl:Class ; rdfs:subClassOf :Thing .\n:Group a owl:Class .\n" +
            ":inGroup a owl:ObjectProperty ; rdfs:label \"in Group\" ; rdfs:domain :Thing ; rdfs:range :Group ; rdfs:comment \"Links a Thing to its group.\" .\n",
        expectedMatch: /### `:State`[\s\S]*?\*\*Properties\*\*\n\n- `:inGroup` in Group {2}\n {2}Links a Thing to its group\.\n {2}- `:State` — `:inGroup` \("in Group"\) → \[`:Group`\]\(#group\)\n {2}- Property type: object\n {2}- Inherited from: \[`:Thing`\]\(#thing\)\n/,
        recipeConfig: [{ op: "Ontology Summary", args: ["Auto", "Markdown", false, 10, true, "en", ""] }],
    },
    {
        name: "Ontology Summary: union domain applies to each member class",
        input: VEHICLES_TTL,
        expectedMatch: /\n {4}:Boat\n[\s\S]*?\n {8}:hullLength\n {10}- :Boat — :hullLength → xsd:decimal\n[\s\S]*\n {2}:Wheel\n {4}Properties:\n {6}:hullLength\n {8}- :Wheel — :hullLength → xsd:decimal\n/,
        recipeConfig: [{ op: "Ontology Summary", args: ["Auto", "Text report", false, 10, true, "en", ""] }],
    },
    {
        name: "Ontology Summary: global and unmatched properties are listed once",
        input: VEHICLES_TTL,
        expectedMatch: /Properties that apply to any class \(no domain, or owl:Thing\)\n {2}:colour\n {4}- owl:Thing — :colour → xsd:string\n {4}- Property type: datatype\n {2}:note\n {4}Free-text note\.\n {4}- \(any class\) — :note → \(any\)\n {4}- Property type: annotation\n\nProperties whose domain matches no class\n {2}:chargeLevel\n {4}- :Battery and :Car — :chargeLevel → xsd:decimal\n {4}- Property type: datatype$/,
        recipeConfig: [{ op: "Ontology Summary", args: ["Auto", "Text report", false, 10, true, "en", ""] }],
    },
    {
        name: "Ontology Summary: language filter excludes other languages",
        input: VEHICLES_TTL,
        unexpectedMatch: /Tout ce qui transporte|Une petite ontologie/,
        recipeConfig: [{ op: "Ontology Summary", args: ["Auto", "Text report", false, 10, true, "en", ""] }],
    },
    {
        name: "Ontology Summary: language filter selects French descriptions",
        input: VEHICLES_TTL,
        expectedMatch: /:Vehicle\n {4}Description: {3}Tout ce qui transporte\./,
        recipeConfig: [{ op: "Ontology Summary", args: ["Auto", "Text report", false, 10, true, "fr", ""] }],
    },
    {
        name: "Ontology Summary: Markdown class section",
        input: VEHICLES_TTL,
        expectedMatch: /### `:Boat`\n\n\*\*Path:\*\* \[`:Vehicle`\]\(#vehicle\) › `:Boat` {2}\n\*\*Subclass of:\*\* \[`:Vehicle`\]\(#vehicle\) {2}\n\*\*IRI:\*\* `http:\/\/example\.org\/v#Boat`\n\n\*\*Properties\*\*\n\n- `:hullLength`\n {2}- `:Boat` — `:hullLength` → `xsd:decimal`\n {2}- Property type: datatype\n- `:hasOwner` {2}\n {2}Who owns the vehicle\.\n {2}- `:Boat` — `:hasOwner` → \[`:Person`\]\(#person\)\n {2}- Property type: object\n {2}- Inherited from: \[`:Vehicle`\]\(#vehicle\)\n- `:hasPrimaryOwner`\n {2}- `:Boat` — `:hasPrimaryOwner` → \[`:Person`\]\(#person\) \(via `:hasOwner`\)\n {2}- Property type: object\n {2}- Inherited from: \[`:Vehicle`\]\(#vehicle\)\n {2}- Domain via: `:hasOwner`\n/,
        recipeConfig: [{ op: "Ontology Summary", args: ["Auto", "Markdown", true, 10, true, "en", ""] }],
    },
    {
        name: "Ontology Summary: Markdown rendered with Render Markdown",
        input: VEHICLES_TTL,
        expectedMatch: /<h3 id="user-content-electriccar"><code>:ElectricCar<\/code><\/h3>[\s\S]*<li><code>:hasWheel<\/code>\n<ul>\n<li><code>:ElectricCar<\/code> — <code>:hasWheel<\/code> → <a href="#user-content-wheel"><code>:Wheel<\/code><\/a><\/li>\n<li>Property type: object<\/li>\n<li>Inherited from: <a href="#user-content-car"><code>:Car<\/code><\/a><\/li>\n<\/ul>/,
        recipeConfig: [
            { op: "Ontology Summary", args: ["Auto", "Markdown", true, 10, true, "en", ""] },
            { op: "Render Markdown", args: [false, true] },
        ],
    },
    {
        name: "Ontology Summary: HTML output renders the Markdown report",
        input: VEHICLES_TTL,
        expectedMatch: /^<div style="font-family: var\(--primary-font-family\); white-space: normal"><h1[\s\S]*<h3 id="user-content-electriccar"><code>:ElectricCar<\/code><\/h3>[\s\S]*<li><code>:hasWheel<\/code>\n<ul>\n<li><code>:ElectricCar<\/code> — <code>:hasWheel<\/code> → <a href="#user-content-wheel"><code>:Wheel<\/code><\/a><\/li>\n<li>Property type: object<\/li>\n<li>Inherited from: <a href="#user-content-car"><code>:Car<\/code><\/a><\/li>\n<\/ul>/,
        recipeConfig: [{ op: "Ontology Summary", args: ["Auto", "HTML", true, 10, true, "en", ""] }],
    },
    {
        name: "Ontology Summary: HTML output passes Markdown to a following operation",
        input: VEHICLES_TTL,
        expectedMatch: /^# [\s\S]*## Class hierarchy\n/,
        recipeConfig: [
            { op: "Ontology Summary", args: ["Auto", "HTML", true, 10, false, "en", ""] },
            { op: "Remove whitespace", args: [false, false, false, false, false, false] },
        ],
    },
    {
        name: "Ontology Summary: Markdown contents and hierarchy link to sections",
        input: VEHICLES_TTL,
        expectedMatch: /\*\*Contents:\*\* \[Counts\]\(#counts\) · \[Namespaces\]\(#namespaces\) · \[Class hierarchy\]\(#class-hierarchy\) · \[Classes\]\(#classes\) · \[Properties for any class\]\(#properties-that-apply-to-any-class\) · \[Properties matching no class\]\(#properties-whose-domain-matches-no-class\)\n[\s\S]*## Class hierarchy\n\n- \[`:Battery`\]\(#battery\)\n- \[`:Person`\]\(#person\)\n- \[`:Vehicle`\]\(#vehicle\)\n {2}- \[`:Boat`\]\(#boat\)\n {2}- \[`:Car`\]\(#car\)\n {4}- \[`:ElectricCar`\]\(#electriccar\)\n/,
        recipeConfig: [{ op: "Ontology Summary", args: ["Auto", "Markdown", true, 10, true, "en", ""] }],
    },
    {
        name: "Ontology Summary: Markdown links class names inside expressions",
        input: VEHICLES_TTL,
        expectedMatch: /\*\*Equivalent to:\*\* \[`:Car`\]\(#car\) and \(`:poweredBy` some \[`:Battery`\]\(#battery\)\)[\s\S]*- `:hasWheel` min 4 \[`:Wheel`\]\(#wheel\) \*\(from \[`:Car`\]\(#car\)\)\*/,
        recipeConfig: [{ op: "Ontology Summary", args: ["Auto", "Markdown", true, 10, true, "en", ""] }],
    },
    {
        name: "Ontology Summary: Markdown class anchors follow heading order and labels",
        input: `@prefix : <http://ex.org/#> . @prefix owl: <http://www.w3.org/2002/07/owl#> . @prefix rdfs: <http://www.w3.org/2000/01/rdf-schema#> .
:Car a owl:Class ; rdfs:label "Fish & Chips" .
:Classes a owl:Class ; rdfs:subClassOf :Car .`,
        expectedMatch: /- \[`:Car`\]\(#car-fish--chips\) Fish \\& Chips\n {2}- \[`:Classes`\]\(#classes-1\)\n[\s\S]*### `:Car` Fish \\& Chips\n/,
        recipeConfig: [{ op: "Ontology Summary", args: ["Auto", "Markdown", true, 10, true, "en", ""] }],
    },
    {
        name: "Ontology Summary: Markdown without class details has no class links",
        input: VEHICLES_TTL,
        expectedMatch: /## Class hierarchy\n\n- `:Battery`\n- `:Person`\n- `:Vehicle`\n {2}- `:Boat`\n {2}- `:Car`\n {4}- `:ElectricCar`\n- `:Wheel`\n?$/,
        recipeConfig: [{ op: "Ontology Summary", args: ["Auto", "Markdown", true, 10, false, "en", ""] }],
    },
    {
        name: "Ontology Summary: JSON includes class details",
        input: VEHICLES_TTL,
        expectedMatch: /"iri": "http:\/\/example\.org\/v#Wheel",\s+"name": ":Wheel",\s+"label": null,\s+"depth": 0,[\s\S]*"propertiesMatchingNoClass": \[\s+\{\s+"iri": "http:\/\/example\.org\/v#chargeLevel"/,
        recipeConfig: [{ op: "Ontology Summary", args: ["Auto", "JSON", false, 10, true, "en", ""] }],
    },
    {
        name: "Ontology Summary: text report",
        input: PIZZA_TTL,
        expectedOutput: `Ontology
IRI:          http://example.org/pizza
Version IRI:  http://example.org/pizza/1.0
Title:        Pizza ontology
Input format: Turtle

Counts
  Triples                18
  Distinct subjects      7
  Classes                4
  Object properties      1
  Restrictions           1

Namespaces (by usage)
  :     http://example.org/pizza#  (19)
  owl:  http://www.w3.org/2002/07/owl#  (10)
  rdfs: http://www.w3.org/2000/01/rdf-schema#  (8)
  rdf:  http://www.w3.org/1999/02/22-rdf-syntax-ns#  (7)
        http://example.org/  (3)
        http://example.org/pizza/  (1)

Class hierarchy
  :Food
    :Mozzarella
    :Pizza "Pizza, Italian"
      :Margherita`,
        recipeConfig: [{ op: "Ontology Summary", args: ["Auto", "Text report", true, 10, false, "en", ""] }],
    },
    {
        name: "Ontology Summary: max tree depth",
        input: PIZZA_TTL,
        expectedMatch: /Class hierarchy\n {2}:Food\n {4}… \(2 subclasses below max depth\)$/,
        recipeConfig: [{ op: "Ontology Summary", args: ["Auto", "Text report", true, 1, false, "en", ""] }],
    },
    {
        name: "Ontology Summary: counts CSV rendered with To Table",
        input: PIZZA_TTL,
        expectedMatch: /^\+-+\+-+\+\n\| metric +\| count \|\n\+-+\+-+\+\n\| Triples +\| 18 +\|\n/,
        recipeConfig: [
            { op: "Ontology Summary", args: ["Auto", "Counts CSV", false, 10, false, "en", ""] },
            { op: "To Table", args: [",", "\\r\\n", true, "ASCII"] },
        ],
    },
    {
        name: "Ontology Summary: SKOS concept schemes, hierarchy, details and collections",
        input: SKOS_TTL,
        expectedMatch: /SKOS concept schemes +1\n {2}SKOS concepts +5\n {2}SKOS collections +1\n[\s\S]*\nConcept schemes\n {2}:scheme "Animals"\n {4}A small thesaurus\.\n {4}Concepts in scheme: 5\n {4}Top concepts: {7}:animal\n\nConcept hierarchy \(skos:broader\)\n {2}:animal "Animal"\n {4}:bird "Bird"\n {4}:mammal "Mammal"\n {6}:dog "Dog"\n {6}:wolf "Wolf"\n[\s\S]*\n {4}:mammal "Mammal"\n {6}Notation: {6}A\.1\n {6}Broader: {7}:animal\n {6}Also known as: Mammalian\n {6}Description: {3}Feeds its young with milk\.\n {6}In scheme: {5}:scheme\n {6}Narrower \(2\):\n[\s\S]*\n {6}:dog "Dog"\n {8}Broader: {7}:mammal\n {8}Related: {7}:wolf\n {8}In scheme: {5}:scheme\n {8}Mappings: {6}skos:exactMatch http:\/\/www\.wikidata\.org\/entity\/Q144\n[\s\S]*\nCollections\n {2}:pets "Pets"\n {4}:bird "Bird"\n {4}:dog "Dog"$/,
        recipeConfig: [{ op: "Ontology Summary", args: ["Auto", "Text report", true, 10, true, "en", ""] }],
    },
    {
        name: "Ontology Summary: a SKOS vocabulary leaves out the empty class sections",
        input: SKOS_TTL,
        unexpectedMatch: /Class hierarchy|Class details|no classes|no owl:Ontology/,
        recipeConfig: [{ op: "Ontology Summary", args: ["Auto", "Text report", true, 10, true, "en", ""] }],
    },
    {
        name: "Ontology Summary: SKOS Markdown is titled by the scheme and links concepts",
        input: SKOS_TTL,
        expectedMatch: /^# Animals\n[\s\S]*\[Concept hierarchy\]\(#concept-hierarchy\)[\s\S]*\n {2}- \[`:mammal`\]\(#mammal-mammal\) Mammal\n[\s\S]*\n### `:mammal` Mammal\n/,
        recipeConfig: [{ op: "Ontology Summary", args: ["Auto", "Markdown", true, 10, true, "en", ""] }],
    },
    {
        name: "Ontology Graph: SKOS concepts with broader, top concept, related, mapping and member edges",
        input: SKOS_TTL,
        expectedMatch: /^(?=[\s\S]*"id":"http:\/\/example\.org\/animals\/scheme","label":"Animals"[^}]*"group":"scheme")(?=[\s\S]*"id":"http:\/\/example\.org\/animals\/dog","label":"Dog"[^}]*"group":"concept")(?=[\s\S]*"from":"http:\/\/example\.org\/animals\/dog","to":"http:\/\/example\.org\/animals\/mammal","title":"skos:broader[^"]*","subClassOf":true,"broader":true)(?=[\s\S]*"from":"http:\/\/example\.org\/animals\/bird","to":"http:\/\/example\.org\/animals\/animal")(?=[\s\S]*"from":"http:\/\/example\.org\/animals\/animal","to":"http:\/\/example\.org\/animals\/scheme","label":"top concept of")(?=[\s\S]*"from":"http:\/\/example\.org\/animals\/dog","to":"http:\/\/example\.org\/animals\/wolf","label":"related"[^}]*"arrows":\{"to":\{"enabled":false\}\})(?=[\s\S]*"label":"exactMatch")(?=[\s\S]*"from":"http:\/\/example\.org\/animals\/pets","to":"http:\/\/example\.org\/animals\/dog","label":"member")(?![\s\S]*skos\/core#Concept")/,
        recipeConfig: [
            { op: "Ontology Graph", args: ["Auto", "Classes and properties", 200, "Label, else prefixed name", "Force-directed", "", "en", "TBox only"] },
            { op: "JSON Minify", args: [] },
        ],
    },
    {
        name: "Ontology Graph: SKOS class hierarchy view has only the concept tree",
        input: SKOS_TTL,
        expectedMatch: /^\{"truncated":false,"totalNodes":6,"totalEdges":5,(?![\s\S]*"label":"(related|member|exactMatch)")/,
        recipeConfig: [
            { op: "Ontology Graph", args: ["Auto", "Class hierarchy", 200, "Prefixed name", "Hierarchical", "", "en", "TBox only"] },
            { op: "JSON Minify", args: [] },
        ],
    },
    {
        name: "Ontology Graph: data that uses SKOS concepts is ABox",
        input: SKOS_TTL,
        expectedMatch: /^\{"truncated":false,"totalNodes":2,"totalEdges":1,[\s\S]*"from":"http:\/\/example\.org\/animals\/doc1","to":"http:\/\/example\.org\/animals\/dog","label":"dcterms:subject"/,
        recipeConfig: [
            { op: "Ontology Graph", args: ["Auto", "Classes and properties", 200, "Prefixed name", "Force-directed", "", "en", "ABox only"] },
            { op: "JSON Minify", args: [] },
        ],
    },
    {
        name: "Ontology Graph: SKOS types go in the tooltip in the all triples view",
        input: SKOS_TTL,
        unexpectedMatch: /"to":"http:\/\/www\.w3\.org\/2004\/02\/skos\/core#Concept"/,
        recipeConfig: [
            { op: "Ontology Graph", args: ["Auto", "All triples", 200, "Prefixed name", "Force-directed", "", "en"] },
            { op: "JSON Minify", args: [] },
        ],
    },
]);
