export default {
  introspection: {
    type: "sdl",
    paths: ["./schema.graphql"],
  },
  website: {
    template: "carbon-multi-page",
    output: "./docs",
    options: {
      appTitle: "Magidoc Smoke API",
    },
  },
};
