import { DEFAULT_BASE_URL } from "../constants";

export default defineAppConfig({
  ui: {
    colors: {
      primary: "violet",
      neutral: "zinc",
    },
  },
  gqlmd: {
    siteTitle: "GraphQL API",
    githubUrl: undefined as string | undefined,
    shikiTheme: "github-dark",
    baseURL: DEFAULT_BASE_URL,
  },
});
