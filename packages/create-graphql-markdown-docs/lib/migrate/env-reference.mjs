/** A whole-value `${VAR}` reference; anything else in a value is replaced. */
const ENV_REFERENCE = /^\$\{(\w+)\}$/;

/**
 * The variable name of a whole-value `${VAR}` reference, or undefined.
 * @param {string} value
 * @returns {string | undefined}
 */
export const envReferenceName = (value) => ENV_REFERENCE.exec(value)?.[1];
