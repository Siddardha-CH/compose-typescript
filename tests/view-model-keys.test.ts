import { expect, it } from "vitest";
import { ViewModel, flushSync, mutableStateOf, rememberViewModel, renderComposable } from "../src/framework.ts";
import { Text } from "../src/ui/index.ts";

it("rememberViewModel() clears a ViewModel and makes a new one when a key changes", async () => {
  const log: string[] = [];
  class Task extends ViewModel {
    constructor(readonly id: string) {
      super();
      this.viewModelScope.launch((signal) => { log.push(`load ${id}`); signal.addEventListener("abort", () => log.push(`stop ${id}`)); });
    }
    protected onCleared() { log.push(`clear ${this.id}`); }
  }
  const [id, other] = [mutableStateOf("a"), mutableStateOf(0)];
  const box = document.createElement("div");
  const app = renderComposable(box, () => {
    const vm = rememberViewModel(id.value, () => new Task(id.value));
    Text(`${vm.id} ${other.value}`);
  });
  await Promise.resolve();
  other.value = 1;
  flushSync();
  expect([box.textContent, log]).toEqual(["a 1", ["load a"]]);
  id.value = "b";
  flushSync();
  expect([box.textContent, log]).toEqual(["b 1", ["load a", "stop a", "clear a", "load b"]]);
  app.dispose();
  expect(log.slice(4)).toEqual(["stop b", "clear b"]);
});
