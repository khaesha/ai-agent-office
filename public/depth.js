function shader(gl, type, source) {
  const handle = gl.createShader(type);
  gl.shaderSource(handle, source);
  gl.compileShader(handle);
  if (!gl.getShaderParameter(handle, gl.COMPILE_STATUS)) {
    gl.deleteShader(handle);
    return null;
  }
  return handle;
}

export function createDepthRenderer() {
  const canvas = document.createElement('canvas');
  const gl = canvas.getContext('webgl', { alpha: true, antialias: true, depth: true });
  if (!gl) return null;

  const vertex = shader(gl, gl.VERTEX_SHADER, `
    attribute vec3 position;
    attribute vec3 color;
    uniform vec2 viewport;
    varying vec3 faceColor;
    void main() {
      vec2 pixel = position.xy / viewport;
      gl_Position = vec4(pixel.x * 2.0 - 1.0, 1.0 - pixel.y * 2.0, position.z, 1.0);
      faceColor = color;
    }
  `);
  const fragment = shader(gl, gl.FRAGMENT_SHADER, `
    precision mediump float;
    varying vec3 faceColor;
    void main() {
      gl_FragColor = vec4(faceColor, 1.0);
    }
  `);
  if (!vertex || !fragment) return null;

  const program = gl.createProgram();
  gl.attachShader(program, vertex);
  gl.attachShader(program, fragment);
  gl.linkProgram(program);
  gl.deleteShader(vertex);
  gl.deleteShader(fragment);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) return null;

  const buffer = gl.createBuffer();
  const position = gl.getAttribLocation(program, 'position');
  const color = gl.getAttribLocation(program, 'color');
  const viewport = gl.getUniformLocation(program, 'viewport');
  const colors = new Map();
  const floatsPerVertex = 6;
  let vertices = new Float32Array(32_768);
  let used = 0;

  function writeVertex(point, rgb) {
    vertices.set(point, used);
    vertices.set(rgb, used + 3);
    used += floatsPerVertex;
  }

  return {
    get available() { return !gl.isContextLost(); },

    begin(width, height) {
      if (canvas.width !== width || canvas.height !== height) {
        canvas.width = width;
        canvas.height = height;
      }
      used = 0;
    },

    face(points, fill) {
      let rgb = colors.get(fill);
      if (!rgb) {
        const hex = Number.parseInt(fill.slice(1), 16);
        rgb = [(hex >> 16) / 255, ((hex >> 8) & 255) / 255, (hex & 255) / 255];
        colors.set(fill, rgb);
      }
      const required = used + (points.length - 2) * 3 * floatsPerVertex;
      if (required > vertices.length) {
        const larger = new Float32Array(Math.max(required, vertices.length * 2));
        larger.set(vertices);
        vertices = larger;
      }
      for (let i = 1; i < points.length - 1; i++) {
        writeVertex(points[0], rgb);
        writeVertex(points[i], rgb);
        writeVertex(points[i + 1], rgb);
      }
    },

    draw(context, width, height) {
      gl.viewport(0, 0, canvas.width, canvas.height);
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      gl.enable(gl.DEPTH_TEST);
      gl.depthFunc(gl.LEQUAL);
      gl.useProgram(program);
      gl.uniform2f(viewport, width, height);
      gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
      gl.bufferData(gl.ARRAY_BUFFER, vertices.subarray(0, used), gl.DYNAMIC_DRAW);
      gl.enableVertexAttribArray(position);
      gl.enableVertexAttribArray(color);
      const stride = floatsPerVertex * Float32Array.BYTES_PER_ELEMENT;
      gl.vertexAttribPointer(position, 3, gl.FLOAT, false, stride, 0);
      gl.vertexAttribPointer(color, 3, gl.FLOAT, false, stride, stride / 2);
      gl.drawArrays(gl.TRIANGLES, 0, used / floatsPerVertex);
      context.drawImage(canvas, 0, 0, width, height);
    },
  };
}
