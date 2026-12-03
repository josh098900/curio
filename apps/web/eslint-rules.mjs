// Curio's own lint rules, as a local plugin, `curio`. Each rule stands alone, so a block in
// eslint.config.mjs turns one on or off without repeating the others, as a single
// no-restricted-syntax list would make it. eslint.config.test.ts checks every rule.

/** A rule that refuses whatever matches any of `selectors`, each with its own message. */
function refuse(description, selectors) {
  return {
    meta: { type: "problem", docs: { description }, schema: [] },
    create(context) {
      return Object.fromEntries(
        selectors.map(({ selector, message }) => [
          selector,
          (node) => context.report({ node, message }),
        ]),
      );
    },
  };
}

// Every file in src/server starts with `import "server-only"`, so Next.js fails the build if
// client code imports one (.claude/rules/frontend/web.md).
const requireServerOnly = {
  meta: {
    type: "problem",
    docs: {
      description: 'Files in src/server start with import "server-only".',
    },
    schema: [],
    messages: {
      missing: 'Files in src/server start with `import "server-only";`.',
    },
  },
  create(context) {
    return {
      Program(program) {
        const first = program.body[0];
        // Only the bare form counts: TypeScript drops `import {} from` and `import type`.
        const serverOnly =
          first?.type === "ImportDeclaration" &&
          first.source.value === "server-only" &&
          first.importKind !== "type" &&
          /^import\s*["']server-only["']/.test(
            context.sourceCode.getText(first),
          );
        if (!serverOnly)
          context.report({ node: first ?? program, messageId: "missing" });
      },
    };
  },
};

export const supabaseMessage =
  "Reach Supabase through the data access layer in src/server.";
// Outside src/server, nothing reaches the Supabase client or the backend calls directly: a server
// action gets its one call from action(), and a page reads through a data access function in
// src/server (.claude/rules/frontend/web.md).
export const dataAccessMessage =
  "Reach the backend through action() in a server action, or a data access function in src/server.";

// import() can reach what a plain import can't, so it gets the same refusals, and a name lint
// can't read is refused too. Plain imports are no-restricted-imports' job.
const dataAccessImports = refuse(
  "import() reaches Supabase and the backend calls only through src/server.",
  [
    {
      selector: "ImportExpression[source.value=/^@supabase\\//]",
      message: supabaseMessage,
    },
    {
      selector: "ImportExpression[source.value=/server\\/(supabase|backend)$/]",
      message: dataAccessMessage,
    },
    {
      selector: 'ImportExpression[source.type!="Literal"]',
      message: "Give import() a plain string, so lint can check what it loads.",
    },
  ],
);

// Text a person wrote is rendered escaped, never run (UT-VAL-13). React escapes what it renders,
// so these are the ways round it: raw HTML in a prop, a frame's srcDoc, writing HTML into the
// page, and Mapbox's popup HTML. A safe use needs a reviewed exception in eslint.config.mjs.
const rawHtmlMessage =
  "Render text a person wrote as text. Raw HTML would let it run (UT-VAL-13).";
const noRawHtml = refuse(
  "Text a person wrote is rendered as text, never as HTML.",
  [
    "JSXAttribute[name.name='dangerouslySetInnerHTML']",
    "Property[key.name='dangerouslySetInnerHTML']",
    "JSXAttribute[name.name=/^srcdoc$/i]",
    "AssignmentExpression[left.property.name=/^(innerHTML|outerHTML)$/]",
    "CallExpression[callee.property.name=/^(insertAdjacentHTML|setHTML|createContextualFragment)$/]",
    "CallExpression[callee.object.name='document'][callee.property.name=/^(write|writeln)$/]",
  ].map((selector) => ({ selector, message: rawHtmlMessage })),
);

// Server code checks the session with getClaims(), which verifies the token. getSession() reads
// the cookie without checking it, so it's refused, however it's reached: called, passed around,
// destructured or named by a string (WEB-ACT-03). So is onAuthStateChange, whose callback gets
// the same unchecked session, and any computed name on .auth, which lint couldn't read. These
// catch mistakes; code written to get round them is for review to catch.
const getSessionMessage =
  "Check the session with getClaims(). getSession() reads the cookie without verifying it (WEB-ACT-03).";
const noGetSession = refuse("The session is checked with getClaims().", [
  ...[
    "MemberExpression[property.name='getSession']",
    "MemberExpression[property.value='getSession']",
    "MemberExpression > TemplateLiteral.property[quasis.0.value.cooked='getSession']",
    "ObjectPattern > Property[key.name='getSession']",
    "ObjectPattern > Property[key.value='getSession']",
    "MemberExpression[property.name='onAuthStateChange']",
  ].map((selector) => ({ selector, message: getSessionMessage })),
  {
    selector: "MemberExpression[computed=true][object.property.name='auth']",
    message: "Name auth methods plainly, so lint can check them (WEB-ACT-03).",
  },
]);

// The tests' shared fakes in test/ are for tests alone.
const noTestSupport = refuse(
  "Only tests import the shared fakes in test/.",
  [
    "ImportDeclaration",
    "ImportExpression",
    "ExportAllDeclaration",
    "ExportNamedDeclaration",
  ].map((node) => ({
    selector: `${node}[source.value=/^(\\.\\.?\\/)+test\\//]`,
    message: "Only tests import the shared fakes in test/.",
  })),
);

// The CSP runs styles only with its nonce, so a style attribute in server-rendered HTML is refused
// (T14). Style with a CSS Module class instead.
const noInlineStyle = refuse("No inline styles, which the CSP refuses.", [
  {
    selector: "JSXAttribute[name.name='style']",
    message:
      "Use a CSS Module class: the CSP refuses inline styles in server-rendered HTML (WEB-ACT-12).",
  },
]);

// Server actions live only in src/features/<feature>/actions.ts, each made with action() from
// src/server/action.ts, where the tests find and check every one (WEB-ACT-01, 02 and 04). So
// "use server" is refused anywhere else, and inside a function even there: with { inActions: true }
// only the file's own directive is allowed. The selectors read the string's value, not its source
// text, so an escape such as "use\x20server" can't hide one.
const useServerMessage =
  'Server actions go in src/features/<feature>/actions.ts, with "use server" as its first line, each made with action() (WEB-ACT-01).';
const useServerPlacement = {
  meta: {
    type: "problem",
    docs: { description: '"use server" only starts a feature\'s actions.ts.' },
    schema: [
      {
        type: "object",
        properties: { inActions: { type: "boolean" } },
        additionalProperties: false,
      },
    ],
  },
  create(context) {
    const inActions = context.options[0]?.inActions === true;
    const directive = "ExpressionStatement[expression.value='use server']";
    return {
      [inActions ? `:function ${directive}` : directive](node) {
        context.report({ node, message: useServerMessage });
      },
    };
  },
};

export const curio = {
  meta: { name: "curio" },
  rules: {
    "require-server-only": requireServerOnly,
    "data-access-imports": dataAccessImports,
    "no-raw-html": noRawHtml,
    "no-get-session": noGetSession,
    "no-test-support": noTestSupport,
    "no-inline-style": noInlineStyle,
    "use-server-placement": useServerPlacement,
  },
};
