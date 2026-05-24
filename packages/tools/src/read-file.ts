import { readFile as fsReadFile } from "node:fs/promises";
import type { ToolDefinition, ToolResult } from "./types.js";

export const readFileTool: ToolDefinition = {
  name: "read_file",
  description: "Read the content of a local file",
  parameters: {
    type: "object",
    properties: {
      path: { type: "string", description: "Absolute path to the file" },
    },
    required: ["path"],
  },
  execute: async (args) => {
    const path = args.path as string;
    if (!path) {
      return { success: false, data: "", error: "Missing path parameter" };
    }

    try {
      const content = await readFileContent(path);
      return { success: true, data: content };
    } catch (error) {
      return {
        success: false,
        data: "",
        error: `Read failed: ${error instanceof Error ? error.message : "Unknown error"}`,
      };
    }
  },
};

export async function readFileContent(path: string): Promise<string> {
  const buffer = await fsReadFile(path, "utf-8");
  return buffer.slice(0, 10000);
}
