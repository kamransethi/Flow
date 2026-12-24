// Form fenced-block helpers (spec 198). A ```form fence is a LinkedContentNode
// with format "form" rendered live by contentRenderers/formRenderer.ts. The
// content is a form-js JSON schema string; only the panel and view renderers
// parse it into the engine's schema object.

export interface FormSchemaShape {
  type?: string;
  id?: string;
  components: unknown[];
  [key: string]: unknown;
}

const DEFAULT_FORM_SCHEMA = {
  type: "default",
  id: "Form_1",
  components: [
    {
      type: "textfield",
      key: "fullName",
      label: "Full name",
      validate: { required: true },
    },
    {
      type: "textfield",
      key: "email",
      label: "Email",
      validate: { required: true },
    },
    {
      type: "select",
      key: "priority",
      label: "Priority",
      values: [
        { label: "High", value: "high" },
        { label: "Normal", value: "normal" },
        { label: "Low", value: "low" },
      ],
    },
    {
      type: "textarea",
      key: "notes",
      label: "Notes",
    },
    {
      type: "button",
      key: "submit",
      label: "Submit request",
      action: "submit",
    },
  ],
};

export const FORM_STUB = JSON.stringify(DEFAULT_FORM_SCHEMA, null, 2);

/** Parse a form-js schema from the fenced block / .form file text. */
export function parseFormSchema(raw: string): FormSchemaShape {
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch (err) {
    const reason = err instanceof Error ? err.message : String(err);
    throw new Error(`The form schema is not valid JSON: ${reason}`, {
      cause: err,
    });
  }
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    throw new Error("The form schema must be a JSON object.");
  }
  const schema = parsed as Partial<FormSchemaShape>;
  if (!Array.isArray(schema.components)) {
    throw new Error("The form schema must contain a components array.");
  }
  return schema as FormSchemaShape;
}
