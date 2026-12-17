const TYPES = { object: (v) => v && typeof v === "object" && !Array.isArray(v),
  array: Array.isArray, string: (v) => typeof v === "string",
  number: (v) => typeof v === "number", integer: Number.isInteger,
  boolean: (v) => typeof v === "boolean", null: (v) => v === null };

export function validate(node, schema, path = "$") {
  const errs = [];
  if (!schema || typeof schema !== "object") return errs;

  if (schema.const !== undefined && node !== schema.const) errs.push(`${path}: const`);
  if (schema.enum && !schema.enum.includes(node)) errs.push(`${path}: enum`);
  if (schema.type) {
    const types = [].concat(schema.type);
    if (!types.some((t) => TYPES[t]?.(node))) { errs.push(`${path}: type ${types.join("|")}`); return errs; }
  }
  if (typeof node === "number") {
    if (schema.minimum != null && node < schema.minimum) errs.push(`${path}: minimum`);
    if (schema.maximum != null && node > schema.maximum) errs.push(`${path}: maximum`);
  }
  if (typeof node === "string") {
    if (schema.minLength != null && node.length < schema.minLength) errs.push(`${path}: minLength`);
    if (schema.maxLength != null && node.length > schema.maxLength) errs.push(`${path}: maxLength`);
    if (schema.pattern && !new RegExp(schema.pattern).test(node)) errs.push(`${path}: pattern`);
    if (schema.format === "uri") {
      try {
        const url = new URL(node);
        if (url.protocol !== "http:" && url.protocol !== "https:") errs.push(`${path}: format uri`);
      } catch {
        errs.push(`${path}: format uri`);
      }
    }
  }
  if (Array.isArray(node)) {
    if (schema.maxItems != null && node.length > schema.maxItems) errs.push(`${path}: maxItems`);
    if (schema.items) node.forEach((v, i) => errs.push(...validate(v, schema.items, `${path}[${i}]`)));
  }
  if (node && typeof node === "object" && !Array.isArray(node)) {
    for (const k of schema.required ?? []) if (!(k in node)) errs.push(`${path}: missing ${k}`);
    for (const [k, v] of Object.entries(node)) {
      const sub = schema.properties?.[k] ?? schema.additionalProperties;
      if (sub) errs.push(...validate(v, sub, `${path}.${k}`));
      else if (schema.properties) errs.push(`${path}: unexpected ${k}`);
    }
  }
  return errs;
}
