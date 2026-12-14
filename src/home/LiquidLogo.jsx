// Liquid-metal logo. Shader and bevel method adapted from paper-design/liquid-logo (PolyForm Shield 1.0.0).
import { useEffect, useRef, useState } from 'react'

const VERT = `#version 300 es
precision mediump float;
in vec2 a_position; out vec2 vUv;
void main(){ vUv = .5*(a_position+1.); gl_Position = vec4(a_position,0.,1.); }`

const FRAG = `#version 300 es
precision mediump float;
in vec2 vUv; out vec4 fragColor;
uniform sampler2D u_image_texture; uniform float u_time; uniform float u_ratio; uniform float u_img_ratio;
uniform float u_patternScale; uniform float u_refraction; uniform float u_edge; uniform float u_patternBlur; uniform float u_liquid;
uniform vec3 u_c1; uniform vec3 u_c2;
#define PI 3.14159265358979323846
vec3 mod289(vec3 x){return x-floor(x*(1./289.))*289.;} vec2 mod289(vec2 x){return x-floor(x*(1./289.))*289.;}
vec3 permute(vec3 x){return mod289(((x*34.)+1.)*x);}
float snoise(vec2 v){const vec4 C=vec4(0.211324865405187,0.366025403784439,-0.577350269189626,0.024390243902439);
vec2 i=floor(v+dot(v,C.yy)); vec2 x0=v-i+dot(i,C.xx); vec2 i1=(x0.x>x0.y)?vec2(1.,0.):vec2(0.,1.);
vec4 x12=x0.xyxy+C.xxzz; x12.xy-=i1; i=mod289(i);
vec3 p=permute(permute(i.y+vec3(0.,i1.y,1.))+i.x+vec3(0.,i1.x,1.));
vec3 m=max(0.5-vec3(dot(x0,x0),dot(x12.xy,x12.xy),dot(x12.zw,x12.zw)),0.); m=m*m; m=m*m;
vec3 x=2.*fract(p*C.www)-1.; vec3 h=abs(x)-0.5; vec3 ox=floor(x+0.5); vec3 a0=x-ox;
m*=1.79284291400159-0.85373472095314*(a0*a0+h*h); vec3 g; g.x=a0.x*x0.x+h.x*x0.y; g.yz=a0.yz*x12.xz+h.yz*x12.yw; return 130.*dot(m,g);}
vec2 get_img_uv(){ vec2 u=vUv-.5; if(u_ratio>u_img_ratio){u.x=u.x*u_ratio/u_img_ratio;}else{u.y=u.y*u_img_ratio/u_ratio;} u+=.5; u.y=1.-u.y; return u;}
vec2 rotate(vec2 uv,float th){return mat2(cos(th),sin(th),-sin(th),cos(th))*uv;}
float chan(float c1,float c2,float sp,vec3 w,float eb,float b){ float ch=c2; float bl=u_patternBlur+eb;
 ch=mix(ch,c1,smoothstep(.0,bl,sp)); float bo=w[0]; ch=mix(ch,c2,smoothstep(bo-bl,bo+bl,sp));
 b=smoothstep(.2,.8,b); bo=w[0]+.4*(1.-b)*w[1]; ch=mix(ch,c1,smoothstep(bo-bl,bo+bl,sp));
 bo=w[0]+.5*(1.-b)*w[1]; ch=mix(ch,c2,smoothstep(bo-bl,bo+bl,sp)); bo=w[0]+w[1]; ch=mix(ch,c1,smoothstep(bo-bl,bo+bl,sp));
 float gt=(sp-w[0]-w[1])/w[2]; float gr=mix(c1,c2,smoothstep(0.,1.,gt)); ch=mix(ch,gr,smoothstep(bo-bl,bo+bl,sp)); return ch;}
float frame(vec2 uv,float fw){float a=smoothstep(0.,fw,uv.x)*smoothstep(1.,1.-fw,uv.x); a*=smoothstep(0.,fw,uv.y)*smoothstep(1.,1.-fw,uv.y); return a;}
void main(){
 vec2 uv=vUv; uv.y=1.-uv.y; uv.x*=u_ratio; float diagonal=uv.x-uv.y; float t=.001*u_time;
 vec2 img_uv=get_img_uv(); vec4 img=texture(u_image_texture,img_uv);
 vec3 color1=u_c1; vec3 color2=u_c2+.1*smoothstep(.7,1.3,uv.x+uv.y);
 float edge=img.r; vec2 g=uv-.5; float dist=length(g+vec2(0.,.2*diagonal)); g=rotate(g,(.25-.2*diagonal)*PI);
 float bulge=1.-pow(1.8*dist,1.2); bulge*=pow(uv.y,.3);
 float cw=u_patternScale; float t1=.12/cw*(1.-.4*bulge); float t2=.07/cw*(1.+.4*bulge); float wr=1.-t1-t2;
 float opacity=1.-smoothstep(.9-.5*u_edge,1.-.5*u_edge,edge); opacity*=frame(img_uv,0.01);
 float noise=snoise(uv-t); edge+=(1.-edge)*u_liquid*noise;
 float refr=clamp(1.-bulge,0.,1.); float dir=g.x+diagonal;
 dir-=2.*noise*diagonal*(smoothstep(0.,1.,edge)*smoothstep(1.,0.,edge));
 bulge*=clamp(pow(uv.y,.1),.3,1.); dir*=(.1+(1.1-edge)*bulge); dir*=smoothstep(1.,.7,edge);
 dir+=.18*(smoothstep(.1,.2,uv.y)*smoothstep(.4,.2,uv.y)); dir+=.03*(smoothstep(.1,.2,1.-uv.y)*smoothstep(.4,.2,1.-uv.y));
 dir*=(.5+.5*pow(uv.y,2.)); dir*=cw; dir-=t;
 float rr=refr+.03*bulge*noise; float rb=1.3*refr;
 rr+=5.*(smoothstep(-.1,.2,uv.y)*smoothstep(.5,.1,uv.y))*(smoothstep(.4,.6,bulge)*smoothstep(1.,.4,bulge)); rr-=diagonal;
 rb+=(smoothstep(0.,.4,uv.y)*smoothstep(.8,.1,uv.y))*(smoothstep(.4,.6,bulge)*smoothstep(.8,.4,bulge)); rb-=.2*edge;
 rr*=u_refraction; rb*=u_refraction;
 vec3 w=vec3(cw*t1,cw*t2,wr); w[1]-=.02*smoothstep(.0,1.,edge+bulge);
 float r=chan(color1.r,color2.r,mod(dir+rr,1.),w,0.02+.03*u_refraction*bulge,bulge);
 float gg=chan(color1.g,color2.g,mod(dir,1.),w,0.01/(1.-diagonal),bulge);
 float b=chan(color1.b,color2.b,mod(dir-rb,1.),w,.01,bulge);
 fragColor=vec4(vec3(r,gg,b)*opacity,opacity);
}`

/** Render glyphs to a mask and solve a Poisson equation for a smooth bevel (same idea as liquid-logo). */
function buildMask(text, size) {
  const c = document.createElement('canvas')
  c.width = c.height = size
  const x = c.getContext('2d', { willReadFrequently: true })
  x.fillStyle = '#fff'; x.fillRect(0, 0, size, size)
  x.fillStyle = '#000'; x.textAlign = 'center'; x.textBaseline = 'middle'
  x.font = `700 ${size * 0.74}px "Noto Serif JP", serif`
  x.fillText(text, size / 2, size * 0.53)
  const d = x.getImageData(0, 0, size, size).data
  const N = size * size
  const inside = new Uint8Array(N)
  for (let i = 0; i < N; i++) inside[i] = d[i * 4] < 128 ? 1 : 0
  const edge = new Uint8Array(N)
  for (let y = 0; y < size; y++) for (let xx = 0; xx < size; xx++) {
    const i = y * size + xx
    if (!inside[i]) continue
    if (xx === 0 || y === 0 || xx === size - 1 || y === size - 1 || !inside[i - 1] || !inside[i + 1] || !inside[i - size] || !inside[i + size]) edge[i] = 1
  }
  let u = new Float32Array(N), nu = new Float32Array(N)
  for (let it = 0; it < 220; it++) {
    for (let i = size; i < N - size; i++) {
      if (!inside[i] || edge[i]) { nu[i] = 0; continue }
      nu[i] = (0.01 + u[i + 1] + u[i - 1] + u[i + size] + u[i - size]) / 4
    }
    const t = u; u = nu; nu = t
  }
  let max = 0
  for (let i = 0; i < N; i++) if (u[i] > max) max = u[i]
  const out = new ImageData(size, size)
  for (let i = 0; i < N; i++) {
    // Thin kanji strokes would vanish against the thickest stroke, so the bevel saturates early
    // and every inside pixel stays below the shader's opacity threshold.
    const r = Math.min(1, u[i] / ((max || 1) * 0.45))
    const g = inside[i] ? 255 * 0.68 * (1 - Math.pow(r, 1.6)) : 255
    out.data[i * 4] = out.data[i * 4 + 1] = out.data[i * 4 + 2] = g
    out.data[i * 4 + 3] = 255
  }
  return out
}

export default function LiquidLogo({ text = '読', size = 220, dark }) {
  const ref = useRef()
  const [fallback, setFallback] = useState(false)
  useEffect(() => {
    let raf, dead = false
    const canvas = ref.current
    const gl = canvas.getContext('webgl2', { antialias: true, alpha: true, premultipliedAlpha: true })
    if (!gl) { setFallback(true); return }
    const sh = (src, type) => { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); return gl.getShaderParameter(s, gl.COMPILE_STATUS) ? s : null }
    const vs = sh(VERT, gl.VERTEX_SHADER), fs = sh(FRAG, gl.FRAGMENT_SHADER)
    if (!vs || !fs) { setFallback(true); return }
    const p = gl.createProgram(); gl.attachShader(p, vs); gl.attachShader(p, fs); gl.linkProgram(p); gl.useProgram(p)
    const U = (n) => gl.getUniformLocation(p, n)
    const buf = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, buf)
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW)
    const loc = gl.getAttribLocation(p, 'a_position'); gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0)
    const px = Math.round(size * Math.min(devicePixelRatio, 2))
    canvas.width = canvas.height = px
    gl.viewport(0, 0, px, px)
    gl.uniform1f(U('u_ratio'), 1); gl.uniform1f(U('u_img_ratio'), 1)
    gl.uniform1f(U('u_patternScale'), 2); gl.uniform1f(U('u_refraction'), 0.015)
    gl.uniform1f(U('u_edge'), 0.4); gl.uniform1f(U('u_patternBlur'), 0.005); gl.uniform1f(U('u_liquid'), 0.07)
    const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches
    document.fonts.load('700 40px "Noto Serif JP"', text).finally(() => {
      if (dead) return
      const img = buildMask(text, 360)
      const tex = gl.createTexture(); gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, tex)
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR)
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE)
      gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1)
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, img.width, img.height, 0, gl.RGBA, gl.UNSIGNED_BYTE, img.data)
      gl.uniform1i(U('u_image_texture'), 0)
      let t = 0, last = performance.now()
      const frame = (now) => {
        t += (now - last) * 0.3; last = now
        gl.uniform1f(U('u_time'), t)
        gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4)
        if (!reduce) raf = requestAnimationFrame(frame)
      }
      raf = requestAnimationFrame(frame)
    })
    return () => { dead = true; cancelAnimationFrame(raf) }
  }, [text, size])
  useEffect(() => {
    const gl = ref.current?.getContext('webgl2')
    if (!gl) return
    const p = gl.getParameter(gl.CURRENT_PROGRAM)
    if (!p) return
    gl.uniform3fv(gl.getUniformLocation(p, 'u_c1'), dark ? [0.98, 0.95, 0.92] : [0.99, 0.97, 0.94])
    gl.uniform3fv(gl.getUniformLocation(p, 'u_c2'), dark ? [0.12, 0.08, 0.06] : [0.16, 0.1, 0.07])
  })
  if (fallback) return <div style={{ width: size, height: size, display: 'grid', placeItems: 'center', font: `600 ${size * 0.6}px var(--jp)`, color: '#fff' }}>{text}</div>
  return <canvas ref={ref} style={{ width: size, height: size, display: 'block' }} aria-label="Yomi-Logo: das Zeichen 読" role="img" />
}
