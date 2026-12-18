import { readFileSync } from "node:fs";
import type { SyntaxNode, SyntaxParser, SyntaxTree } from "./syntax.ts";

interface Exports {
  memory: WebAssembly.Memory;
  alloc(len: number): number;
  dealloc(ptr: number, len: number): void;
  parse(ptr: number, len: number): number;
}

interface Output {
  kinds: string[];
  /** Kind, start, end and number of children of each node, in prefix order. */
  nodes: number[];
  errors: [message: string, start: number, end: number][];
}

const headerSize = 4;

/** Typst's official parser, compiled to WebAssembly from `crates/typst-parser`. */
export class WasmSyntaxParser implements SyntaxParser {
  readonly #module: WebAssembly.Module;
  #exports: Exports;

  constructor(wasm: Uint8Array<ArrayBuffer>) {
    this.#module = new WebAssembly.Module(wasm);
    this.#exports = this.#instantiate();
  }

  static fromFile(path: string | URL): WasmSyntaxParser {
    return new WasmSyntaxParser(new Uint8Array(readFileSync(path)));
  }

  parse(source: string): SyntaxTree {
    const output = this.#run(source);
    let index = 0;
    const read = (): SyntaxNode => {
      const [kind, start, end, count] = output.nodes.slice(index, index + 4) as [
        number, number, number, number,
      ];
      index += 4;
      const children: SyntaxNode[] = [];
      for (let i = 0; i < count; i++) children.push(read());
      return { kind: output.kinds[kind] ?? "Unknown", start, end, children };
    };
    return {
      source,
      root: read(),
      errors: output.errors.map(([message, start, end]) => ({ message, range: { start, end } })),
    };
  }

  #instantiate(): Exports {
    return new WebAssembly.Instance(this.#module).exports as unknown as Exports;
  }

  #run(source: string): Output {
    const bytes = new TextEncoder().encode(source);
    try {
      const { memory, alloc, dealloc, parse } = this.#exports;
      const input = alloc(bytes.length);
      new Uint8Array(memory.buffer).set(bytes, input);
      const result = parse(input, bytes.length);
      const length = new DataView(memory.buffer).getUint32(result, true);
      const json = new TextDecoder().decode(
        new Uint8Array(memory.buffer, result + headerSize, length),
      );
      dealloc(result, headerSize + length);
      return JSON.parse(json) as Output;
    } catch (error) {
      // After a trap, the memory of the instance can no longer be trusted.
      this.#exports = this.#instantiate();
      throw error;
    }
  }
}
