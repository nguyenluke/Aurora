import type { ShaderKind, ShaderLayer } from '../types/project';
import { hexToRgbNormalized } from '../utils/id';
import { SHADER_SOURCES, VERTEX_SHADER_SOURCE } from './shaders';

interface CompiledProgram {
  program: WebGLProgram;
  uniforms: {
    uResolution: WebGLUniformLocation | null;
    uT: WebGLUniformLocation | null;
    uCycles: WebGLUniformLocation | null;
    uScale: WebGLUniformLocation | null;
    uIntensity: WebGLUniformLocation | null;
    uSoftness: WebGLUniformLocation | null;
    uAngle: WebGLUniformLocation | null;
    uOrigin: WebGLUniformLocation | null;
    uDensity: WebGLUniformLocation | null;
    uSeed: WebGLUniformLocation | null;
    uTransparent: WebGLUniformLocation | null;
    uColor0: WebGLUniformLocation | null;
    uColor1: WebGLUniformLocation | null;
    uColor2: WebGLUniformLocation | null;
    uColor3: WebGLUniformLocation | null;
  };
}

/**
 * Reusable single WebGL2 context that renders procedural shader layers to an
 * offscreen canvas, keeping GPU memory low and avoiding browser context limits.
 */
export class ShaderEngine {
  public readonly canvas: HTMLCanvasElement;
  private gl: WebGL2RenderingContext | null = null;
  private programs = new Map<ShaderKind, CompiledProgram>();
  private quadVao: WebGLVertexArrayObject | null = null;
  private quadBuffer: WebGLBuffer | null = null;
  private maxSize = 4096;
  private failed = false;

  constructor() {
    this.canvas = document.createElement('canvas');
    this.initContext();
  }

  private initContext(): void {
    const gl = this.canvas.getContext('webgl2', {
      alpha: true,
      antialias: false,
      depth: false,
      stencil: false,
      premultipliedAlpha: false,
      preserveDrawingBuffer: true,
      powerPreference: 'high-performance',
    });

    if (!gl) {
      this.failed = true;
      return;
    }

    this.gl = gl;
    this.failed = false;
    this.maxSize = Math.min(
      gl.getParameter(gl.MAX_TEXTURE_SIZE) || 4096,
      gl.getParameter(gl.MAX_RENDERBUFFER_SIZE) || 4096
    );

    const vertices = new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]);
    this.quadVao = gl.createVertexArray();
    this.quadBuffer = gl.createBuffer();
    gl.bindVertexArray(this.quadVao);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.quadBuffer);
    gl.bufferData(gl.ARRAY_BUFFER, vertices, gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    gl.bindVertexArray(null);

    this.canvas.addEventListener('webglcontextlost', (e) => {
      e.preventDefault();
      this.programs.clear();
      this.gl = null;
    });

    this.canvas.addEventListener('webglcontextrestored', () => {
      this.initContext();
    });
  }

  public isAvailable(): boolean {
    return !this.failed && this.gl !== null;
  }

  private compileShader(gl: WebGL2RenderingContext, type: number, source: string): WebGLShader | null {
    const shader = gl.createShader(type);
    if (!shader) return null;
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
      console.error('[Aurora ShaderEngine] Compile error:', gl.getShaderInfoLog(shader));
      gl.deleteShader(shader);
      return null;
    }
    return shader;
  }

  private getProgram(kind: ShaderKind): CompiledProgram | null {
    if (!this.gl) return null;
    const cached = this.programs.get(kind);
    if (cached) return cached;

    const gl = this.gl;
    const vs = this.compileShader(gl, gl.VERTEX_SHADER, VERTEX_SHADER_SOURCE);
    const fs = this.compileShader(gl, gl.FRAGMENT_SHADER, SHADER_SOURCES[kind]);
    if (!vs || !fs) {
      if (vs) gl.deleteShader(vs);
      if (fs) gl.deleteShader(fs);
      return null;
    }

    const program = gl.createProgram();
    if (!program) {
      gl.deleteShader(vs);
      gl.deleteShader(fs);
      return null;
    }
    gl.attachShader(program, vs);
    gl.attachShader(program, fs);
    gl.linkProgram(program);
    gl.deleteShader(vs);
    gl.deleteShader(fs);

    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
      console.error('[Aurora ShaderEngine] Link error:', gl.getProgramInfoLog(program));
      gl.deleteProgram(program);
      return null;
    }

    const compiled: CompiledProgram = {
      program,
      uniforms: {
        uResolution: gl.getUniformLocation(program, 'uResolution'),
        uT: gl.getUniformLocation(program, 'uT'),
        uCycles: gl.getUniformLocation(program, 'uCycles'),
        uScale: gl.getUniformLocation(program, 'uScale'),
        uIntensity: gl.getUniformLocation(program, 'uIntensity'),
        uSoftness: gl.getUniformLocation(program, 'uSoftness'),
        uAngle: gl.getUniformLocation(program, 'uAngle'),
        uOrigin: gl.getUniformLocation(program, 'uOrigin'),
        uDensity: gl.getUniformLocation(program, 'uDensity'),
        uSeed: gl.getUniformLocation(program, 'uSeed'),
        uTransparent: gl.getUniformLocation(program, 'uTransparent'),
        uColor0: gl.getUniformLocation(program, 'uColor0'),
        uColor1: gl.getUniformLocation(program, 'uColor1'),
        uColor2: gl.getUniformLocation(program, 'uColor2'),
        uColor3: gl.getUniformLocation(program, 'uColor3'),
      },
    };
    this.programs.set(kind, compiled);
    return compiled;
  }

  public render(layer: ShaderLayer, width: number, height: number, t: number): HTMLCanvasElement | null {
    if (!this.gl) {
      if (!this.failed) this.initContext();
      if (!this.gl) return null;
    }

    const gl = this.gl;
    const targetW = Math.max(2, Math.min(this.maxSize, Math.round(width)));
    const targetH = Math.max(2, Math.min(this.maxSize, Math.round(height)));

    if (this.canvas.width !== targetW || this.canvas.height !== targetH) {
      this.canvas.width = targetW;
      this.canvas.height = targetH;
    }

    const compiled = this.getProgram(layer.shader);
    if (!compiled) return null;

    gl.viewport(0, 0, targetW, targetH);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.disable(gl.BLEND);
    gl.useProgram(compiled.program);

    const { uniforms } = compiled;
    const c0 = hexToRgbNormalized(layer.colors[0]);
    const c1 = hexToRgbNormalized(layer.colors[1]);
    const c2 = hexToRgbNormalized(layer.colors[2]);
    const c3 = hexToRgbNormalized(layer.colors[3]);

    // Ensure normalized loop clock wraps identically at 1.0 -> 0.0
    const wrappedT = ((t % 1) + 1) % 1;
    const playT = layer.reverse ? (wrappedT === 0 ? 0 : 1 - wrappedT) : wrappedT;

    gl.uniform2f(uniforms.uResolution, targetW, targetH);
    gl.uniform1f(uniforms.uT, playT);
    gl.uniform1f(uniforms.uCycles, Math.max(1, Math.round(layer.cycles)));
    gl.uniform1f(uniforms.uScale, layer.scale);
    gl.uniform1f(uniforms.uIntensity, layer.intensity);
    gl.uniform1f(uniforms.uSoftness, layer.softness);
    gl.uniform1f(uniforms.uAngle, (layer.angle * Math.PI) / 180);
    gl.uniform2f(uniforms.uOrigin, layer.originX, 1 - layer.originY);
    gl.uniform1f(uniforms.uDensity, layer.density);
    gl.uniform1f(uniforms.uSeed, layer.seed);
    gl.uniform1f(uniforms.uTransparent, layer.transparent ? 1 : 0);
    gl.uniform3f(uniforms.uColor0, c0[0], c0[1], c0[2]);
    gl.uniform3f(uniforms.uColor1, c1[0], c1[1], c1[2]);
    gl.uniform3f(uniforms.uColor2, c2[0], c2[1], c2[2]);
    gl.uniform3f(uniforms.uColor3, c3[0], c3[1], c3[2]);

    gl.bindVertexArray(this.quadVao);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    gl.bindVertexArray(null);

    return this.canvas;
  }

  public dispose(): void {
    if (!this.gl) return;
    for (const p of this.programs.values()) {
      this.gl.deleteProgram(p.program);
    }
    this.programs.clear();
    if (this.quadBuffer) this.gl.deleteBuffer(this.quadBuffer);
    if (this.quadVao) this.gl.deleteVertexArray(this.quadVao);
    this.gl.getExtension('WEBGL_lose_context')?.loseContext();
    this.gl = null;
  }
}
