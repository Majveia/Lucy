import type { Ctx } from '../../core/types';
import { skyDome } from '../../core/scene-kit';
import { EYE_GLSL } from './glsl';

/** Everything at infinity: the light of a universe bent into a ring, and later the lives too far away to be counted one by one */
export function makeSky(ctx: Ctx, E: Record<string, { value: any }>) {
  return skyDome(ctx.U, /* glsl */ `${EYE_GLSL}
    uniform vec4 uRing; /* angular radius, intensity, tightness, how much is still outside the ring */ uniform vec4 uInf; /* x lives at infinity, y gold wave, z drift, w fall */
    /* point lens: a source at beta (in Einstein radii) is seen at y = theta/thetaE, beta = y - 1/y; near y = 1 every star becomes an arc */
    vec3 eRing(vec3 rd){
      float th=acos(clamp(-rd.z,-1.0,1.0)), ph=atan(rd.y,rd.x)/L_TAU+0.5; float y=th/max(uRing.x,1e-4); float px=length(fwidth(rd))*0.7/max(uRing.x,1e-4); float b=y-1.0/max(y,1e-3), ab=abs(b)+1e-4, L=log2(ab); float y4=y*y*y*y; float soft=0.010+px*0.8; float mu=y>1.0?1.0/(1.0-1.0/y4+soft):y4/(1.0-y4+soft); float fall=y>1.0?exp(-(y-1.0)*uRing.z):exp(-(1.0-y)*uRing.z*2.6)*step(0.2,y); mu=min(mu,60.0);
      float dL=px*(1.0+1.0/max(y*y,0.05))/(ab*0.693); float fib=0.0, wsum=0.0; for(int i=0;i<5;i++){ float fi=float(i), f=exp2(fi)*0.16; float k=1.0-smoothstep(0.10,0.45,dL*f*3.0); float dir=mod(fi,2.0)*2.0-1.0; float n=textureLod(tNoise2,vec2(ph*(1.0+fi)+uT*0.012*dir*(1.0+fi*0.5)+fi*0.31,L*f+fi*0.37+uT*0.006),0.0).x; n=mix(0.30,pow(clamp(1.0-abs(n*2.0-1.0)*1.35,0.0,1.0),3.0),k); float w=1.0/(1.0+fi*0.35); fib+=n*w; wsum+=w; } fib/=wsum;
      /* single stars, drawn out along the ring */
      vec3 arcs=vec3(0.0); for(int j=0;j<3;j++){ float fj=float(j); float u=L*(1.6+fj*1.1)+fj*3.7; float ku=floor(u); float bb=exp2((ku+0.5-fj*3.7)/(1.6+fj*1.1)); float nA=clamp(floor(2.0+26.0*bb),2.0,90.0); float s2=(mod(ku,2.0)*2.0-1.0)*0.006*(1.0+fj); float a=(ph+uT*s2+l_hash11(ku+fj*57.0))*nA; float ka=mod(floor(a),nA); vec2 h=l_hash22(vec2(ka+31.0*step(b,0.0),ku*3.0+fj*77.0)); float len=mix(0.20,0.46,h.x)*clamp(0.55/bb,0.16,1.0); float da=abs(fract(a)-0.5)/len; float du=(fract(u)-0.2-0.6*h.y)/((1.6+fj*1.1)); float rad=abs(du)*0.693*ab/max(1.0+1.0/max(y*y,0.05),1.0); float w=0.0035+px*0.75; float g=exp(-rad*rad/(w*w))*smoothstep(1.0,0.0,da)*step(0.42,h.y); float hot=pow(h.x,3.0); vec3 c=mix(mix(vec3(1.0,0.62,0.24),vec3(1.0,0.93,0.82),h.y),vec3(0.62,0.36,1.0),step(0.72,fract(h.x*7.0+h.y))); arcs+=c*g*(0.35+3.4*hot)*0.0035/w; }
      float side=0.5+0.5*sin(ph*L_TAU+0.9+uT*0.05); vec3 warm=mix(vec3(1.0,0.50,0.13),vec3(1.0,0.80,0.52),side), cold=vec3(0.50,0.22,1.0); float out_=smoothstep(1.0,1.16,y); vec3 body=mix(warm,cold,out_*0.80+0.10*(1.0-side)); float core=exp(-abs(y-1.0)/(0.0045+px)); body=mix(body,vec3(1.0,0.93,0.80),core*0.8);
      vec3 c=body*pow(fib,1.5)*min(mu,5.0)*fall*0.42*(0.35+0.95*side)+arcs*fall*(1.0+min(mu,8.0)*0.20)+vec3(1.0,0.90,0.72)*core*3.2*(0.40+0.90*side)*min(1.0,0.010/(px+0.004));
      /* the light that has gone round once more: a hair inside */ float y2=0.935; float w2=0.0016+px*0.6; c+=vec3(1.0,0.74,0.40)*exp(-l_sq((y-y2)/w2))*0.9*(0.3+0.7*side)*0.0016/w2*smoothstep(0.0,0.02,uRing.x);
      return c*uRing.y; }
    vec3 eInf(vec3 rd){ vec3 c=vec3(0.0); float px=length(fwidth(rd))*0.7; for(int j=0;j<3;j++){ float fj=float(j), n=15.0*exp2(fj*0.95); vec3 a=abs(rd); float m=max(a.x,max(a.y,a.z)); vec3 q=rd/m; vec2 uv=a.x>=m?q.yz+vec2(q.x*7.0,3.0):a.y>=m?q.xz+vec2(q.y*7.0,13.0):q.xy+vec2(q.z*7.0,23.0); vec2 g=uv*n, ig=floor(g); vec3 h=l_hash32(ig+fj*91.0); vec2 d=(fract(g)-0.2-0.6*h.xy)/n; float w=px*0.80; float s=exp(-dot(d,d)/(w*w)); float br=pow(h.z,4.0)*(1.0-0.25*fj); c+=mix(l_kelvin(mix(2600.0,9500.0,h.x*h.x)),GOLD*1.4,uInf.y)*s*(0.55*br*br)*(0.75+0.25*sin(uT*0.7+h.x*40.0))/(1.0+fj*0.5); } float f=max(-rd.z,0.0); float n1=textureLod(tNoise2,rd.xy*0.35+vec2(0.31,uT*0.0006),2.0).x; c*=0.35+1.3*n1; c+=mix(mix(vec3(0.20,0.30,0.75),vec3(1.0,0.55,0.24),smoothstep(0.90,1.0,f)),GOLD,uInf.y)*(0.0022+0.010*pow(f,6.0)+0.026*pow(f,60.0))*(0.35+1.3*n1); return c*uInf.x; }
    vec3 sky(vec3 rd, vec2 uv){ vec3 c=vec3(0.0); if(uRing.y>0.0005) c+=eRing(rd); if(uInf.x>0.0005) c+=eInf(rd); return c; }`, E);
}
