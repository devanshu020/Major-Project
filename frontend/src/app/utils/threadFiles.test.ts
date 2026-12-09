// @vitest-environment jsdom
import { describe, it, expect, beforeEach } from "vitest";
import {
  extractThreadFilePaths,
  filterFilesForThread,
  getThreadStoredFiles,
  addThreadStoredFiles,
  removeThreadStoredFile,
  getPendingNewThreadFiles,
  addPendingNewThreadFiles,
  clearPendingNewThreadFiles,
} from "./threadFiles";
import type { AgentFile } from "@/app/lib/agentFiles";

describe("threadFiles", () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  describe("extractThreadFilePaths", () => {
    it("extracts paths from tool calls", () => {
      const messages = [
        {
          type: "ai",
          tool_calls: [
            { id: "1", name: "write_file", args: { path: "/processed/resume.md" } },
            { id: "2", name: "render_resume_pdf", args: { yaml_path: "/tailored_resume/role/cv.yaml" } },
          ],
        },
      ];
      const paths = extractThreadFilePaths(messages as any);
      expect(paths.has("/processed/resume.md")).toBe(true);
      expect(paths.has("/tailored_resume/role/cv.yaml")).toBe(true);
    });

    it("extracts paths from upload message notes", () => {
      const messages = [
        {
          type: "human",
          content: "Uploaded: resume.pdf, cover.pdf\n\nPlease tailor this.",
        },
      ];
      const paths = extractThreadFilePaths(messages as any);
      expect(paths.has("/upload/resume.pdf")).toBe(true);
      expect(paths.has("/upload/cover.pdf")).toBe(true);
    });

    it("extracts virtual paths mentioned in message text", () => {
      const messages = [
        {
          type: "ai",
          content: "Wrote research to /research/senior-dev/job.md and generated /interview_battlecard/senior-dev/job.pdf.",
        },
      ];
      const paths = extractThreadFilePaths(messages as any);
      expect(paths.has("/research/senior-dev/job.md")).toBe(true);
      expect(paths.has("/interview_battlecard/senior-dev/job.pdf")).toBe(true);
    });
  });

  describe("filterFilesForThread", () => {
    const allFiles: AgentFile[] = [
      {
        path: "/upload/resume.pdf",
        content: "pdf",
        encoding: "base64",
        source: "artifact",
        sourceKey: "/upload/resume.pdf",
      },
      {
        path: "/upload/other.pdf",
        content: "pdf",
        encoding: "base64",
        source: "artifact",
        sourceKey: "/upload/other.pdf",
      },
      {
        path: "/tailored_resume/dev/resume.pdf",
        content: "pdf",
        encoding: "base64",
        source: "artifact",
        sourceKey: "/tailored_resume/dev/resume.pdf",
      },
      {
        path: "/tailored_resume/dev/resume.yaml",
        content: "yaml",
        encoding: "utf-8",
        source: "artifact",
        sourceKey: "/tailored_resume/dev/resume.yaml",
      },
    ];

    it("returns empty array if thread has no file paths", () => {
      expect(filterFilesForThread(allFiles, new Set())).toEqual([]);
    });

    it("matches exact files and directory siblings", () => {
      const threadPaths = new Set(["/upload/resume.pdf", "/tailored_resume/dev/resume.pdf"]);
      const filtered = filterFilesForThread(allFiles, threadPaths);
      const paths = filtered.map((f) => f.path);
      expect(paths).toContain("/upload/resume.pdf");
      expect(paths).toContain("/tailored_resume/dev/resume.pdf");
      expect(paths).toContain("/tailored_resume/dev/resume.yaml");
      expect(paths).not.toContain("/upload/other.pdf");
    });
  });

  describe("localStorage persistence", () => {
    it("manages thread stored files", () => {
      expect(getThreadStoredFiles("t1")).toEqual([]);
      addThreadStoredFiles("t1", ["/upload/a.pdf"]);
      expect(getThreadStoredFiles("t1")).toEqual(["/upload/a.pdf"]);
      addThreadStoredFiles("t1", ["/upload/b.pdf"]);
      expect(getThreadStoredFiles("t1")).toContain("/upload/a.pdf");
      expect(getThreadStoredFiles("t1")).toContain("/upload/b.pdf");
      removeThreadStoredFile("t1", "/upload/a.pdf");
      expect(getThreadStoredFiles("t1")).toEqual(["/upload/b.pdf"]);
    });

    it("manages pending new thread files", () => {
      expect(getPendingNewThreadFiles()).toEqual([]);
      addPendingNewThreadFiles(["/upload/pending.pdf"]);
      expect(getPendingNewThreadFiles()).toEqual(["/upload/pending.pdf"]);
      clearPendingNewThreadFiles();
      expect(getPendingNewThreadFiles()).toEqual([]);
    });
  });
});
