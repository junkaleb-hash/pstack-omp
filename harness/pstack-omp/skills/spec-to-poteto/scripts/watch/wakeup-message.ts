// Wake-up message and tag composition for the main pane.
import type { WorkerState } from "./types";

const pad2 = (n: number) => String(n).padStart(2, "0");

/** `w<pid>-HHMMSS` (local time); unique per watchdog run. */
export function makeRunId(pid: number, date: Date): string {
  return `w${pid}-${pad2(date.getHours())}${pad2(date.getMinutes())}${pad2(date.getSeconds())}`;
}

export function makeTag(name: string, runId: string): string {
  return `[poteto-watch:${name}:${runId}]`;
}

/** The text pasted into the main pane for a worker that reached `state`. */
export function composeWakeup(state: WorkerState, name: string, workerPane: string, tag: string): string {
  switch (state) {
    case "idle_finished":
      return `/skill:spec-to-poteto 回收 ${name} ${tag} 工作窗口 ${workerPane} 已完成并进入空闲，请按回收流程核验 D/E 与提交；通过则合入基分支、关标签并删工作树，未通过则停止并向用户汇报。`;
    case "waiting_for_answer":
      return `${tag} 工作窗口 ${workerPane}（${name}）停在问答框等待回答。请读屏并从其最新会话日志提取问题转告用户，暂不回收。`;
    default:
      return `${tag} 工作窗口 ${workerPane}（${name}）已停止（状态：${state}）。请检查分支 ${name} 与最新会话日志：若已全部验收并本地提交请运行 /skill:spec-to-poteto 回收 ${name}，否则向用户汇报中断原因。`;
  }
}
