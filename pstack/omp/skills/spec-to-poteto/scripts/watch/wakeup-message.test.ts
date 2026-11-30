import { describe, expect, test } from "bun:test";
import { composeWakeup, makeRunId, makeTag } from "./wakeup-message";

const tag = makeTag("demo", "w123-101500");

describe("wake-up messages", () => {
  test("run id and tag formats", () => {
    expect(makeRunId(123, new Date(2026, 0, 2, 3, 4, 5))).toBe("w123-030405");
    expect(tag).toBe("[poteto-watch:demo:w123-101500]");
  });
  test("finished worker asks for verification, not a merge", () => {
    expect(composeWakeup("idle_finished", "demo", "12", tag)).toBe(
      "/skill:spec-to-poteto 核验 demo [poteto-watch:demo:w123-101500] 工作窗口 12 已完成并进入空闲，请按核验流程核对 D/E 与提交并向用户汇报；不合并、不关标签，等用户回复「可以合并」再回收。",
    );
  });
  test("asking worker relays the question", () => {
    expect(composeWakeup("waiting_for_answer", "demo", "12", tag)).toBe(
      "[poteto-watch:demo:w123-101500] 工作窗口 12（demo）停在问答框等待回答。请读屏并从其最新会话日志提取问题转告用户，暂不回收。",
    );
  });
  test.each(["exited", "exited_to_shell", "idle_error"] as const)("stopped worker (%s) reports the state", (state) => {
    expect(composeWakeup(state, "demo", "12", tag)).toBe(
      `[poteto-watch:demo:w123-101500] 工作窗口 12（demo）已停止（状态：${state}）。请检查分支 demo 与最新会话日志：若已全部验收并本地提交请运行 /skill:spec-to-poteto 核验 demo，否则向用户汇报中断原因。`,
    );
  });
});
