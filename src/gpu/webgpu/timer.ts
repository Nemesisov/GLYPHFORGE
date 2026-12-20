/**
 * GPU timestamp queries per pipeline stage. Results are read back asynchronously through a small
 * pool of mappable buffers, so the frame loop never waits for the GPU. If all pool buffers are
 * still in flight, that frame is simply not timed.
 */
import type { StageTiming } from '../types';

const MAX_STAGES = 16;
const POOL_SIZE = 4;

export class GpuTimer {
  private readonly querySet: GPUQuerySet;
  private readonly resolveBuffer: GPUBuffer;
  private readonly free: GPUBuffer[] = [];
  private names: string[] = [];
  latest: StageTiming[] | null = null;

  constructor(device: GPUDevice) {
    this.querySet = device.createQuerySet({ type: 'timestamp', count: MAX_STAGES * 2 });
    this.resolveBuffer = device.createBuffer({
      size: MAX_STAGES * 2 * 8,
      usage: GPUBufferUsage.QUERY_RESOLVE | GPUBufferUsage.COPY_SRC,
    });
    for (let i = 0; i < POOL_SIZE; i++) {
      this.free.push(
        device.createBuffer({
          size: MAX_STAGES * 2 * 8,
          usage: GPUBufferUsage.MAP_READ | GPUBufferUsage.COPY_DST,
        }),
      );
    }
  }

  beginFrame(): void {
    this.names = [];
  }

  /** Timestamp writes covering a single pass. */
  pass(name: string): GPUComputePassTimestampWrites | undefined {
    const span = this.span(name);
    if (!span) return undefined;
    return { querySet: this.querySet, beginningOfPassWriteIndex: span.begin, endOfPassWriteIndex: span.end };
  }

  /** A stage made of several passes: put `first` on the first pass and `last` on the last one. */
  multi(
    name: string,
    passCount: number,
  ): { first: GPURenderPassTimestampWrites; last: GPURenderPassTimestampWrites } | undefined {
    const span = this.span(name);
    if (!span) return undefined;
    if (passCount <= 1) {
      const both = {
        querySet: this.querySet,
        beginningOfPassWriteIndex: span.begin,
        endOfPassWriteIndex: span.end,
      };
      return { first: both, last: both };
    }
    return {
      first: { querySet: this.querySet, beginningOfPassWriteIndex: span.begin },
      last: { querySet: this.querySet, endOfPassWriteIndex: span.end },
    };
  }

  private span(name: string): { begin: number; end: number } | undefined {
    if (this.names.length >= MAX_STAGES) return undefined;
    const i = this.names.length;
    this.names.push(name);
    return { begin: i * 2, end: i * 2 + 1 };
  }

  /** Call after encoding all passes; returns a callback to run after `queue.submit`. */
  resolve(encoder: GPUCommandEncoder): (() => void) | null {
    const count = this.names.length;
    if (count === 0) return null;
    const target = this.free.pop();
    if (!target) return null;
    const names = this.names.slice();
    encoder.resolveQuerySet(this.querySet, 0, count * 2, this.resolveBuffer, 0);
    encoder.copyBufferToBuffer(this.resolveBuffer, 0, target, 0, count * 2 * 8);
    return () => {
      target
        .mapAsync(GPUMapMode.READ, 0, count * 2 * 8)
        .then(() => {
          const t = new BigUint64Array(target.getMappedRange(0, count * 2 * 8));
          const out: StageTiming[] = [];
          for (let i = 0; i < count; i++) {
            const begin = t[i * 2]!;
            const end = t[i * 2 + 1]!;
            out.push({ name: names[i]!, ms: end > begin ? Number(end - begin) / 1e6 : 0 });
          }
          target.unmap();
          this.free.push(target);
          this.latest = out;
        })
        .catch(() => {
          // Device lost or destroyed — drop the buffer.
        });
    };
  }

  destroy(): void {
    this.querySet.destroy();
    this.resolveBuffer.destroy();
    for (const b of this.free) b.destroy();
    this.free.length = 0;
  }
}
