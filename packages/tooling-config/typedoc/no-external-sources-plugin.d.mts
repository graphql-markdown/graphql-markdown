import type { Application } from "typedoc";

/** Register the RESOLVE_END hook that drops sources inside installed dependencies. */
export function load(app: Application): void;
