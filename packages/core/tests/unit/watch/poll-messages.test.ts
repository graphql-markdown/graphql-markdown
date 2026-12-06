import { pollerDownMessage } from "../../../src/watch/poll-messages";

describe("pollerDownMessage", () => {
  test("explains an unknown failure without a hint", () => {
    const message = pollerDownMessage(new Error("socket hang up"), {
      gitHost: false,
    });

    expect(message).toContain("socket hang up");
    expect(message).toContain("Keeping the last generated documentation");
    expect(message).not.toContain("Check");
  });

  test("points to the headers or token on an auth failure", () => {
    expect(
      pollerDownMessage(new Error("401"), { hint: "auth", gitHost: false }),
    ).toContain("Check the loader headers or token.");
  });

  test("points to the URL on a 404", () => {
    const message = pollerDownMessage(new Error("404"), {
      hint: "not-found",
      gitHost: false,
    });

    expect(message).toContain("Check the URL or path.");
    expect(message).not.toContain("private repository");
  });

  test("mentions private repositories on a 404 from a git host", () => {
    expect(
      pollerDownMessage("404", { hint: "not-found", gitHost: true }),
    ).toContain("For a private repository, check the token can read it.");
  });

  test("works without any info", () => {
    expect(pollerDownMessage(new Error("boom"))).toContain("boom");
  });
});
