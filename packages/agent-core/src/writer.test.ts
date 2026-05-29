import { describe, expect, it, vi } from "vitest";

const fetchMock = vi.fn();

vi.stubGlobal("fetch", fetchMock);

describe("writer", () => {
  it("normalizes alternate section field names from analyze output", async () => {
    fetchMock.mockResolvedValueOnce({
      ok: true,
      json: async () => ({
        choices: [
          {
            message: {
              content: JSON.stringify({
                sections: [
                  { title: "Finding", analysis: "Important output" },
                  { question: "Follow-up", answer: "More detail" },
                ],
              }),
            },
          },
        ],
      }),
    });

    const { analyze } = await import("./writer.js");
    const sections = await analyze("goal", [{ question: "sub-question", searchQueries: ["query"] }], ["source"]);

    expect(sections).toEqual([
      { heading: "Finding", content: "Important output" },
      { heading: "Follow-up", content: "More detail" },
    ]);
  });

  it("renders markdown from normalized sections", async () => {
    const { renderReportMarkdown } = await import("./writer.js");

    const markdown = renderReportMarkdown({
      title: "Report title",
      summary: "Short summary",
      sections: [
        { heading: "Finding", content: "Important output" },
      ],
    });

    expect(markdown).toContain("# Report title");
    expect(markdown).toContain("## Finding");
    expect(markdown).toContain("Important output");
  });

  it("asks the model to respond in Chinese for Chinese goals", async () => {
    fetchMock.mockResolvedValueOnce({
      ok: true,
      json: async () => ({
        choices: [
          {
            message: {
              content: JSON.stringify({ sections: [] }),
            },
          },
        ],
      }),
    });

    const { analyze } = await import("./writer.js");
    await analyze("虽然但是", [{ question: "用法", searchQueries: ["虽然但是 用法"] }], ["source"]);

    const requestBody = JSON.parse(fetchMock.mock.calls.at(-1)?.[1]?.body as string) as {
      messages: Array<{ role: string; content: string }>;
    };

    expect(requestBody.messages.at(-1)?.content).toContain("Respond in Simplified Chinese");
  });
});
