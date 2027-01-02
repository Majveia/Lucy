import * as THREE from 'three';
import type { Ctx } from '../../core/types';
import { gbufferMaterial } from '../../core/scene-kit';
import { T_GLSL } from './glsl';

/**
 * The flowers that open where he sings and where he has ridden through a note. Three forms, all of them cups: a tulip that hardly opens,
 * a wide bowl of five broad petals, a lily whose tips bend outwards. The petals are only petals (ivory to apricot, the sun comes through
 * them); light is only in the heart and falls a little way up the inside of the cup.
 */
const PET = 6;
/** position = (across -1..1, along 0..1, petal 0..5 | 20 stalk | 30 heart) */
export function bloomGeometry(lite = false) {
  const UC = lite ? [-1, 0, 1] : [-1, -0.5, 0, 0.5, 1], VR = lite ? [0, 0.3, 0.68, 1] : [0, 0.16, 0.36, 0.58, 0.8, 1];
  const v: number[] = [], ix: number[] = []; for (let p = 0; p < PET; p++) { const b = v.length / 3; for (const y of VR) for (const x of UC) v.push(x, y, p); for (let j = 0; j < VR.length - 1; j++) for (let i = 0; i < UC.length - 1; i++) { const a = b + j * UC.length + i; ix.push(a, a + 1, a + UC.length, a + 1, a + UC.length + 1, a + UC.length); } }
  let b = v.length / 3; for (let j = 0; j < 4; j++) v.push(-1, j / 3, 20, 1, j / 3, 20); for (let j = 0; j < 3; j++) ix.push(b + j * 2, b + j * 2 + 1, b + j * 2 + 2, b + j * 2 + 1, b + j * 2 + 3, b + j * 2 + 2); b = v.length / 3; for (let i = 0; i < 6; i++) v.push(Math.cos((i / 6) * 6.2832), Math.sin((i / 6) * 6.2832), 30); v.push(0, 0, 31); for (let i = 0; i < 6; i++) ix.push(b + 6, b + i, b + ((i + 1) % 6));
  const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(v), 3)); g.setIndex(ix); return g;
}
export const BLOOM_V = /* glsl */ `varying vec4 vF; varying vec3 vN1,vP1; flat varying vec2 vS;
  /* g foot, sd seed 0..1 x4, size of the cup (m), height (m), open 0..1, grow 0..1 */
  void bloom(vec3 g, vec4 sd, float size, float hgt, float open, float grow){ float k=position.z, u=position.x, v=position.y, form=floor(sd.x*2.999); float R=size*grow, H=hgt*(0.25+0.75*grow); vec2 w=uWind.xz*0.010*(0.6+0.4*sin(uTime*1.6+sd.y*40.0)); float ta=sd.z*6.2832, tilt=0.16+0.42*sd.w; vec2 ln=vec2(cos(ta),sin(ta))*tilt+w*2.0; vec3 top=g+vec3(ln.x*H*0.45,H,ln.y*H*0.45), A=normalize(vec3(ln.x*1.5,1.0,ln.y*1.5)), X1=normalize(cross(A,vec3(0.31,0.2,0.93))), Y1=cross(A,X1), p, N; float dist=distance(g,uCam);
    if(k<9.0){ float n=form>0.5&&form<1.5?5.0:6.0; if(k>n-0.5){ gl_Position=vec4(2.0,2.0,2.0,1.0); vF=vec4(0.0); vN1=vec3(0.0,1.0,0.0); vP1=g; return; } float lay=mod(k,2.0), an=(k+sd.y+0.07*sin(k*9.0+sd.z*20.0))*6.2832/n; vec3 d=X1*cos(an)+Y1*sin(an), t=cross(A,d);
      /* angle from the axis at the foot and at the tip of a petal */ vec2 th=form<0.5?vec2(1.05,-0.25):form<1.5?vec2(1.30,0.35):vec2(0.55,1.12); th=mix(vec2(0.42,-0.20),th,open)+vec2(0.0,0.10*lay); float W=form<0.5?0.50:form<1.5?0.66:0.46, len=form<0.5?1.15:form<1.5?1.0:1.20; float prof=form<1.5?pow(v,0.55)*sqrt(max(1.0-pow(v,5.0),0.0)):pow(v,0.6)*sqrt(max(1.0-pow(v,3.2),0.0))*1.05;
      /* the curve of the petal: the angle turns evenly, the place is its sum */ float a0=th.x, a1=mix(th.x,th.y,v), am=0.5*(a0+a1), c=cos(0.25*(a1-a0)); vec3 mid=(A*cos(am)+d*sin(am))*v*len*c; vec3 tan1=A*cos(a1)+d*sin(a1); N=normalize(A*sin(a1)-d*cos(a1)); float hw=W*prof*(0.75+0.25*open); p=top+R*(mid+t*u*hw+N*u*u*hw*0.42+d*0.05+N*0.035*sin(u*5.0+v*7.0+k*3.0)*v*v); N=normalize(N-t*u*0.75); vF=vec4(u,v,grow,1.0); }
    else if(k<25.0){ vec3 sd1=normalize(cross(vec3(0.0,1.0,0.0),uCam-g)); p=mix(g,top,v)+sd1*u*max(0.0042*(1.3-0.5*v),0.5/t_ppm(dist)); p.xz-=ln*H*0.30*v*(1.0-v); N=normalize(uCam-g+sd1*u*3.0); vF=vec4(u,v,grow,2.0); }
    else { p=top+(X1*u+Y1*v)*R*0.15+A*R*(k>30.5?0.20:0.10); N=normalize(A+(X1*u+Y1*v)*0.7); vF=vec4(k>30.5?0.0:1.0,0.0,grow,3.0); }
    vS=vec2(form,sd.y); vN1=N; vP1=p; gl_Position=uViewProjJ*vec4(p,1.0); }`;
export const BLOOM_F = /* glsl */ `varying vec4 vF; varying vec3 vN1,vP1; flat varying vec2 vS;
  void main(){ if(vF.w<0.5) discard; vec3 N=normalize(vN1), V=normalize(uCam-vP1); float bk=dot(N,V)<0.0?1.0:0.0; if(bk>0.5) N=-N; vec3 alb, c=vec3(0.0); float thr=0.0, v=vF.y;
    if(vF.w<1.5){ vec3 tip=vS.x<0.5?vec3(0.86,0.50,0.25):vS.x<1.5?vec3(0.88,0.80,0.62):vec3(0.90,0.66,0.46); tip=mix(tip,vec3(0.92,0.84,0.70),fract(vS.y*7.3)*0.6); float vein=0.90+0.10*cos(vF.x*19.0)*smoothstep(0.1,0.5,v); alb=mix(tip*vec3(1.0,0.72,0.36),tip,smoothstep(0.0,0.45,v))*vein; thr=0.55; c=vec3(2.6,1.35,0.38)*exp(-v*v*14.0)*(bk>0.5?1.0:0.35)+vec3(0.50,0.22,0.05)*exp(-v*3.2)*0.5; }
    else if(vF.w<2.5){ alb=vec3(0.05,0.085,0.022); thr=0.2; }
    else { alb=vec3(0.5,0.3,0.06); c=mix(vec3(5.0,3.4,1.5),vec3(2.2,1.1,0.25),vF.x*vF.x); }
    /* the sun comes through the petals */ float L=max(dot(N,uSunDir),0.0), T=max(dot(-N,uSunDir),0.0); c*=vF.z; c+=alb*uSunCol*(0.50*L+thr*alb*T)+alb*mix(vec3(0.050,0.060,0.050),vec3(0.085,0.105,0.150),N.y*0.5+0.5)*l_max3(uSunCol)*0.55; lucyOut(c,0.35,N,alb,0.6,0.0); }`;
export function bloomMaterial(ctx: Ctx, name: string, uniforms: Record<string, { value: any }>, head: string, main: string, defines: Record<string, any> = {}) { return gbufferMaterial(ctx.U, { name, side: THREE.DoubleSide, uniforms, defines, vertex: `${T_GLSL}${head}${BLOOM_V}\nvoid main(){ gl_Position=vec4(2.0,2.0,2.0,1.0); vF=vec4(0.0); vN1=vec3(0.0,1.0,0.0); vP1=vec3(0.0); vS=vec2(0.0); ${main} }`, fragment: BLOOM_F }); }
