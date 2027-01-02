// 무대의 셰이더. 밝은 스튜디오 조명 아래 놓인 유리 결정과 숫자판을 그립니다.
//
// 휴대폰 GPU에서 지켜야 할 것: 규격이 정하지 않은 계산은 기기마다 다르게 나와, 한 점의 NaN이
// 화면 전체로 번질 수 있습니다. 그래서 pow에는 음수를 넣지 않고(제곱은 sq), atan(0, 0)과
// 거꾸로 된 smoothstep을 쓰지 않습니다. sampler2D는 따로 적지 않으면 lowp라서 highp로 정합니다.
export const HEAD = `#version 300 es
precision highp float;
precision highp int;
precision highp sampler2D;
float sq(float x){return x*x;}
float fres(float ndv,float p){return pow(clamp(1.-ndv,0.,1.),p);}
`;

// 반사와 굴절에 비치는 가상의 스튜디오: 밝은 하늘, 비스듬한 조명 판, 윤곽을 잡아 주는 짙은 띠
export const ENV = `
uniform vec3 uTint; uniform float uDim;
float band(float x,float c,float w,float s){return smoothstep(c-w-s,c-w,x)-smoothstep(c+w,c+w+s,x);}
vec3 env(vec3 d){
  float h=d.y*.5+.5;
  vec3 c=mix(vec3(.50,.67,.92),vec3(.95,.985,1.),smoothstep(.15,.85,h));
  float a=atan(d.x,d.z+(abs(d.z)<1e-5?1e-5:0.))+d.y*.55;
  float key=band(sin(a*1.+.6),.72,.16,.03)*smoothstep(-.35,.5,d.y);
  float rim=band(sin(a*2.+2.4),.80,.07,.02);
  float deep=band(sin(a*1.5-1.1),.55,.20,.05)+band(d.y,-.42,.16,.05);
  c=mix(c,vec3(.10,.25,.56),clamp(deep,0.,1.)*.62);
  c+=vec3(1.5,1.6,1.7)*key+vec3(.55,.9,1.3)*rim;
  c=mix(c,c*(uTint*1.5+.25),.28);
  return c*(1.-uDim*.35);
}`;

export const QUAD_VS = `${HEAD}
out vec2 vUv;
void main(){vec2 p=vec2((gl_VertexID<<1)&2,gl_VertexID&2);vUv=p;gl_Position=vec4(p*2.-1.,0.,1.);}`;

export const BG_FS = `${HEAD}
in vec2 vUv; out vec4 o;
uniform float uTime,uAspect,uDim,uTintAmt,uIri; uniform vec3 uTint; uniform vec2 uFocus;
float slab(vec2 p,float ang,float off,float w){vec2 n=vec2(cos(ang),sin(ang));return dot(p,n)-off-w*0.;}
void main(){
  vec2 p=(vUv-.5)*vec2(uAspect,1.);
  vec2 f=uFocus*.5*vec2(uAspect,1.);
  vec3 top=vec3(.955,.985,1.02),bot=vec3(.70,.85,.985);
  vec3 c=mix(bot,top,smoothstep(-.55,.5,p.y+p.x*.12));
  // 크게 겹친 유리판: 경계는 또렷하고 안쪽은 은은하게 밝기가 변합니다.
  for(int i=0;i<6;i++){
    float k=float(i);
    float ang=.62+k*.42+sin(uTime*.035+k*1.7)*.05;
    float d=slab(p-f*.35,ang,-.32+k*.145+sin(uTime*.05+k)*.02,0.);
    float s=smoothstep(0.,.0022,d);
    float fall=exp(-max(d,0.)*(2.6+k*.35));
    vec3 hue=mix(vec3(.66,.87,1.),vec3(.80,.84,1.),mod(k,3.)*.5);
    c=mix(c,c*hue,s*fall*.30);
    c+=vec3(.55,.72,.9)*exp(-abs(d)*420.)*.16*(.5+.5*sin(k*2.+uTime*.25+p.y*3.));
  }
  // 비스듬히 들어오는 빛줄기
  float r=dot(p-vec2(-.2,.6),normalize(vec2(.82,-.57)));
  float q=dot(p-vec2(-.2,.6),normalize(vec2(.57,.82)));
  float shaft=band3(q)*exp(-r*r*.5);
  c+=vec3(.9,.97,1.)*shaft*.07;
  float glow=exp(-dot(p-f,p-f)*3.2);
  c=mix(c,mix(c,vec3(1.),.5),glow*.55);
  c=mix(c,c*mix(vec3(1.),uTint*1.25+.12,.7),uTintAmt*(.25+.55*glow));
  // 무한: 결정을 중심으로 열일곱 갈래로 나뉜 프리즘 빛이 하늘을 천천히 돕니다.
  float e=clamp((uIri-1.)*3.4,0.,1.)*uTintAmt;
  if(e>.001){
    vec2 g=p-f; float gr=length(g); float ga=gr<1e-4?0.:atan(g.y,g.x)+uTime*.03;
    float k=ga*17./6.2832; float cell=floor(k); float fr=fract(k);
    vec3 sp=.5+.5*cos(6.283*(vec3(.02,.20,.40)+cell*.23+gr*.55-uTime*.02));
    vec3 pr=mix(vec3(.40,.66,1.04),vec3(1.10,1.02,1.14),sp);
    c=mix(c,c*pr*1.02,e*(.35+.60*smoothstep(.05,.6,gr)));
    c+=vec3(.75,.9,1.)*exp(-min(fr,1.-fr)*gr*260.)*e*.22*smoothstep(.1,.4,gr);
  }
  // 추첨 중에는 푸른 저녁빛으로 내려가 빛이 돋보이게 합니다.
  vec3 dusk=mix(vec3(.16,.30,.60),vec3(.38,.60,.92),smoothstep(-.5,.5,p.y))*(.75+.5*glow)*mix(vec3(1.),uTint*1.6+.2,.35*uTintAmt);
  c=mix(c,dusk+c*.10,uDim*.86);
  o=vec4(c,1.);
}`.replace('void main(){', 'float band3(float q){return .5+.5*sin(q*9.+sin(q*23.)*.7);}\nvoid main(){');

export const TILE_VS = `${HEAD}
layout(location=0) in vec3 aPos; layout(location=1) in vec3 aNor;
layout(location=2) in vec4 iA; // x, z, 지워지는 시각, 난수
layout(location=3) in vec4 iB; // 숫자판 u, v, 소수 여부, 중심에서의 거리
uniform mat4 uVP; uniform float uTime,uSieve,uConv,uFloor,uLift; uniform vec3 uCore;
out vec3 vW; out vec3 vN; out vec2 vT; out vec4 vI; out float vTop; out vec2 vL;
mat3 rot(vec3 a,float t){float c=cos(t),s=sin(t),k=1.-c;return mat3(c+a.x*a.x*k,a.y*a.x*k+a.z*s,a.z*a.x*k-a.y*s,a.x*a.y*k-a.z*s,c+a.y*a.y*k,a.z*a.y*k+a.x*s,a.x*a.z*k+a.y*s,a.y*a.z*k-a.x*s,c+a.z*a.z*k);}
void main(){
  float prime=iB.z,rnd=iA.w;
  float gone=clamp((uSieve-iA.z)/.55,0.,1.);
  float sweep=exp(-sq(clamp((uSieve-iA.z)*5.,-9.,9.)))*step(.001,uSieve);
  vec3 s=vec3(.385,.07,.385);
  vec3 c=vec3(iA.x,uFloor,iA.y);
  c.y+=sin(uTime*.7+iB.w*.55+rnd*1.2)*.018*(1.-min(uSieve,1.));
  c.y+=sweep*.16;
  mat3 R=mat3(1.);
  if(prime<.5){
    float e=gone*gone;
    R=rot(normalize(vec3(rnd-.5,.05,fract(rnd*7.)-.5)),e*3.4);
    c.y-=e*2.1; s*=1.-.55*e;
  }else{
    float up=smoothstep(0.,1.,uLift-iB.w*.05);
    c.y+=up*(.18+.16*rnd);
    float k=clamp(uConv*1.7-rnd*.7,0.,1.); k=k*k*(3.-2.*k);
    float ang=k*(2.4+rnd*1.5);
    vec2 h=mat2(cos(ang),sin(ang),-sin(ang),cos(ang))*c.xz*(1.-k);
    c=vec3(h.x,mix(c.y,uCore.y,k*k)+sin(k*3.1416)*(.5+rnd*.9),h.y);
    R=rot(normalize(vec3(rnd-.5,1.,fract(rnd*9.)-.5)),k*7.);
    s*=mix(1.,.10,k);
    if(k>.995)s*=0.;
  }
  vec3 w=R*(aPos*s)+c;
  vW=w; vN=R*aNor; vTop=step(.5,aNor.y); vT=iB.xy; vL=aPos.xz+.5; vI=vec4(prime,gone,sweep,rnd);
  gl_Position=uVP*vec4(w,1.);
}`;

export const TILE_FS = `${HEAD}${ENV}
in vec3 vW; in vec3 vN; in vec2 vT; in vec4 vI; in float vTop; in vec2 vL; out vec4 o;
uniform sampler2D uAtlas; uniform vec3 uEye,uFog; uniform float uCells,uConv,uLift,uAlpha,uTime,uShadow,uSieve; uniform vec3 uCore;
void main(){
  vec3 N=normalize(vN),V=normalize(uEye-vW);
  float ndv=max(dot(N,V),0.);
  float F=.05+.95*fres(ndv,4.);
  vec3 base=mix(vec3(.66,.81,.975),vec3(.90,.96,1.02),.5+.5*N.y);
  vec2 e=min(vL,1.-vL); float ed=min(e.x,e.y);
  float w=fwidth(ed)*1.2;
  float line=(1.-smoothstep(.035,.035+w,ed))*vTop;
  vec2 uv=(vT+vec2(vL.x,vL.y))/uCells;
  float ink=texture(uAtlas,uv).r*vTop;
  float prime=vI.x;
  vec3 lit=mix(vec3(.10,.42,1.),uTint,.35);
  vec3 col=base*mix(.80,1.,vTop);
  col=mix(col,vec3(.50,.64,.83),ink*(1.-prime)*.62);
  float on=prime*clamp(.30+uLift*.9,0.,1.);
  col=mix(col,mix(vec3(.86,.94,1.),lit,.30*on),prime*.55);
  col=mix(col,lit,ink*prime*.95);
  col=mix(col,vec3(1.),line*.75);
  // 결정이 드리우는 그늘과 무지갯빛 산란
  vec2 q=vW.xz-uCore.xz; float r=length(q);
  float sh=exp(-r*r*1.5)*uShadow;
  col*=mix(vec3(1.),vec3(.52,.66,.90),sh*.62);
  float an=r<1e-4?0.:atan(q.y,q.x); float ca=pow(clamp(.5+.5*sin(an*7.+uTime*.35+sin(r*5.-uTime*.6)),0.,1.),5.)*smoothstep(.25,.9,r)*exp(-r*.95);
  vec3 disp=.5+.5*cos(6.283*(r*.55+vec3(.0,.13,.28))+uTime*.2);
  col+=mix(disp*vec3(.55,.8,1.),uTint,.35)*ca*.62*uShadow;
  col=mix(col,env(reflect(-V,N)),F*.62*vTop);
  col=mix(col,col*vec3(.30,.44,.74),uDim*.72);
  col+=lit*(line*1.5+ink*1.3+.10)*on*(.25+1.5*uLift)*(.35+uDim);
  col+=mix(vec3(.5,.9,1.),lit,.4)*vI.z*(1.3+line*2.)*vTop;
  col+=lit*uConv*prime*2.6;
  float dist=length(vW.xz);
  float fog=smoothstep(2.6,6.4,dist);
  float a=uAlpha*(1.-fog)*(1.-smoothstep(.35,1.,vI.y)*(1.-prime));
  o=vec4(col,a);
}`;

export const CRYSTAL_VS = `${HEAD}
layout(location=0) in vec3 aPos; layout(location=1) in vec3 aNor; layout(location=2) in vec3 aBar; layout(location=3) in float aRnd;
uniform mat4 uVP,uM; uniform float uCrack; uniform float uMirror; uniform float uFloor;
out vec3 vW,vN,vB; out float vR; out vec4 vC;
void main(){
  vec4 w=uM*vec4(aPos+aNor*uCrack*(.3+aRnd),1.);
  vec3 n=mat3(uM)*aNor;
  if(uMirror>.5){w.y=2.*uFloor-w.y;n.y=-n.y;}
  vW=w.xyz;vN=normalize(n);vB=aBar;vR=aRnd;
  gl_Position=uVP*w;vC=gl_Position;
}`;

export const CRYSTAL_FS = `${HEAD}${ENV}
in vec3 vW,vN,vB; in float vR; in vec4 vC; out vec4 o;
uniform sampler2D uScene; uniform vec3 uEye; uniform float uCharge,uBack,uMirror,uTime,uAlpha,uIri; uniform mat4 uV; uniform vec2 uPx;
void main(){
  vec3 N=normalize(vN),V=normalize(uEye-vW);
  if(dot(N,V)<0.)N=-N;
  float ndv=clamp(dot(N,V),0.,1.);
  float F=.05+.95*fres(ndv,4.);
  vec3 b=vB/max(fwidth(vB),vec3(1e-5));
  float edge=1.-smoothstep(.35,1.35,min(b.x,min(b.y,b.z)));
  float halo=1.-smoothstep(0.,.10,min(vB.x,min(vB.y,vB.z)));
  vec3 R=reflect(-V,N);
  vec3 iri=.5+.5*cos(6.283*(vec3(.0,.16,.33)+ndv*1.1+vR*.35+uTime*.04));
  vec3 tint=mix(uTint,mix(uTint,iri*vec3(.75,.9,1.15)+.1,.75),uIri);
  if(uBack>.5){
    vec3 e=env(R);
    o=vec4(min(e,vec3(1.1))*mix(vec3(1.),tint*1.3,.5)+edge*.35,uAlpha*(.06+.26*edge+.14*F));
    return;
  }
  vec2 suv=vC.xy/vC.w*.5+.5;
  vec3 col=vec3(0.);
  vec3 bn=normalize(vec3(sin(vR*41.+1.),cos(vR*29.)*.8,sin(vR*67.+2.)));
  vec3 bm=normalize(bn.zxy+N*.6);
  for(int i=0;i<3;i++){
    vec3 m=vec3(i==0?1.:0.,i==1?1.:0.,i==2?1.:0.);
    float eta=1./(1.38+.055*float(i));
    vec3 T=refract(-V,N,eta);
    vec2 off=(mat3(uV)*T).xy*.20;
    vec3 sc=textureLod(uScene,clamp(suv+off,.002,.998),0.).rgb;
    col+=m*mix(sc,env(reflect(T,bn))*.62+env(reflect(T,bm))*.38,.58+.22*sin(vR*50.));
  }
  float th=fres(ndv,1.4);
  // 면마다 다른 깊이로 색을 머금어, 밝은 배경에서도 윤곽이 또렷합니다.
  float face=.5+.5*sin(vR*37.+uTime*.25);
  col=min(col,vec3(1.15));
  col*=mix(vec3(1.),tint*1.05+.04,.50+.38*th);
  col*=mix(vec3(.50,.66,.94),vec3(1.06),smoothstep(.1,.85,face*.7+ndv*.45));
  col=mix(col,min(env(R),vec3(1.5)),F*.80);
  float spec=pow(max(dot(R,normalize(vec3(-.45,.75,.5))),0.),90.);
  col+=vec3(1.5,1.6,1.7)*spec;
  col=mix(col,vec3(1.02,1.06,1.1),edge*.62)+halo*tint*.10;
  col+=tint*uCharge*(.22+1.5*edge+1.0*th)+uCharge*uCharge*.22*(tint+.3);
  col=mix(col,col*vec3(.62,.74,.95),uDim*.25);
  if(uMirror>.5){o=vec4(mix(col,vec3(.85,.93,1.),.25),uAlpha*.5);return;}
  o=vec4(col,uAlpha);
}`;

export const RING_VS = `${HEAD}
layout(location=0) in vec3 aPos; layout(location=1) in vec2 aSt;
uniform mat4 uVP,uM; out vec2 vS;
void main(){vS=aSt;gl_Position=uVP*(uM*vec4(aPos,1.));}`;
export const RING_FS = `${HEAD}
in vec2 vS; out vec4 o; uniform vec3 uCol; uniform float uA,uPhase,uSeg,uHot;
void main(){
  float q=fract(vS.x*uSeg); float dash=mix(.45,1.,smoothstep(.08,.085,q)*(1.-smoothstep(.915,.92,q)));
  float head=pow(clamp(1.-fract(vS.x-uPhase),0.,1.),9.);
  o=vec4(mix(uCol,vec3(1.),head*.8)*(1.+uHot*1.6+head*1.8),uA*dash*(.35+.65*head+.5*uHot));
}`;

export const SHARD_VS = `${HEAD}
layout(location=0) in vec3 aPos;
layout(location=1) in vec4 iA; // 방향3, 난수
layout(location=2) in vec4 iB; // 반지름, 크기, 위상, 회전
uniform mat4 uVP; uniform float uTime,uBurst,uIdle,uGather; uniform vec3 uCore;
out vec3 vW,vN; out float vA,vR;
mat3 rot(vec3 a,float t){float c=cos(t),s=sin(t),k=1.-c;return mat3(c+a.x*a.x*k,a.y*a.x*k+a.z*s,a.z*a.x*k-a.y*s,a.x*a.y*k-a.z*s,c+a.y*a.y*k,a.z*a.y*k+a.x*s,a.x*a.z*k+a.y*s,a.y*a.z*k-a.x*s,c+a.z*a.z*k);}
void main(){
  float idle=step(iA.w,uIdle);
  float t=uBurst;
  float fly=1.-exp(-t*(2.2+iA.w*2.4));
  float alive=step(.0001,t)*(1.-smoothstep(1.1+iA.w*.9,2.1+iA.w*1.1,t));
  float a=uTime*.12*(.5+iB.w)+iB.z;
  vec3 orbit=vec3(cos(a),iA.y*.9+sin(uTime*.4+iB.z)*.06,sin(a))*iB.x*1.25;
  orbit*=mix(1.,.12,uGather);
  vec3 b=iA.xyz*fly*(1.3+iB.x*2.1)+vec3(0.,-.16*t*t,0.);
  vec3 c=uCore+mix(orbit,b,step(.0001,t));
  float s=iB.y*mix(idle*.55*(1.-uGather*.6),alive*(1.15-.5*fly),step(.0001,t));
  mat3 R=rot(normalize(iA.zxy+.001),iB.w*6.+uTime*(.3+iB.w*.5)+fly*9.);
  vec3 p=R*(aPos*s)+c;
  vW=p;vN=R*vec3(0.,0.,1.);vR=iA.w;vA=mix(idle,alive,step(.0001,t));
  gl_Position=uVP*vec4(p,1.);
}`;
export const SHARD_FS = `${HEAD}${ENV}
in vec3 vW,vN; in float vA,vR; out vec4 o; uniform vec3 uEye; uniform float uHot,uIri,uTime;
void main(){
  vec3 N=normalize(vN),V=normalize(uEye-vW); if(dot(N,V)<0.)N=-N;
  float ndv=max(dot(N,V),0.),F=.08+.92*fres(ndv,3.);
  vec3 iri=.5+.5*cos(6.283*(vec3(.0,.16,.33)+ndv+vR));
  vec3 t=mix(uTint,iri+.1,uIri*.6);
  vec3 c=mix(t*1.05+.28,env(reflect(-V,N)),.35+.5*F)+t*uHot*1.3;
  o=vec4(c,vA*(.62+.38*F));
}`;

// 결정에서 퍼지는 각진 광선
export const RAY_VS = `${HEAD}
uniform vec2 uC; uniform float uSize,uAspect; out vec2 vP;
void main(){vec2 p=vec2((gl_VertexID&1)*2-1,(gl_VertexID>>1)*2-1);vP=p;gl_Position=vec4(uC+p*uSize*vec2(1./uAspect,1.),0.,1.);}`;
export const RAY_FS = `${HEAD}
in vec2 vP; out vec4 o; uniform vec3 uTint; uniform float uA,uN,uTime,uIri,uStar;
void main(){
  float r=length(vP),a=r<1e-4?0.:atan(vP.y,vP.x);
  float s=pow(clamp(.5+.5*cos(a*uN+uTime*.25),0.,1.),26.)+.6*pow(clamp(.5+.5*cos(a*uN*2.-uTime*.18+1.),0.,1.),60.);
  float ray=s*exp(-r*2.7)*(1.-smoothstep(.55,1.,r));
  float core=exp(-r*r*20.)*.55+exp(-r*6.)*.35;
  float st=(exp(-abs(vP.y)*90.)*exp(-abs(vP.x)*2.6)+exp(-abs(vP.x)*120.)*exp(-abs(vP.y)*5.))*uStar*(1.-smoothstep(.7,1.,r));
  vec3 iri=.5+.5*cos(6.283*(vec3(.0,.14,.30)+r*1.3+a*.16));
  vec3 t=mix(uTint,iri*vec3(.8,.95,1.2),uIri*.7);
  o=vec4((t*1.25+.35)*(ray+core)+vec3(1.,1.05,1.15)*st,1.)*uA;
}`;

export const BRIGHT_FS = `${HEAD}
in vec2 vUv; out vec4 o; uniform sampler2D uT; uniform vec2 uPx; uniform float uCut;
void main(){
  vec3 c=vec3(0.);
  for(int i=0;i<4;i++){vec2 d=vec2(float(i&1)-.5,float(i>>1)-.5)*2.*uPx;vec3 s=texture(uT,vUv+d).rgb;if(any(isnan(s)))s=vec3(0.);c+=max(clamp(s,0.,6.)-uCut,0.)*.9;}
  o=vec4(c*.25,1.);
}`;
export const DOWN_FS = `${HEAD}
in vec2 vUv; out vec4 o; uniform sampler2D uT; uniform vec2 uPx;
void main(){vec3 c=texture(uT,vUv).rgb*4.;c+=texture(uT,vUv+uPx).rgb+texture(uT,vUv-uPx).rgb+texture(uT,vUv+uPx*vec2(1.,-1.)).rgb+texture(uT,vUv-uPx*vec2(1.,-1.)).rgb;o=vec4(c/8.,1.);}`;
export const UP_FS = `${HEAD}
in vec2 vUv; out vec4 o; uniform sampler2D uT; uniform vec2 uPx;
void main(){
  vec3 c=texture(uT,vUv+vec2(-uPx.x*2.,0.)).rgb+texture(uT,vUv+vec2(uPx.x*2.,0.)).rgb+texture(uT,vUv+vec2(0.,uPx.y*2.)).rgb+texture(uT,vUv-vec2(0.,uPx.y*2.)).rgb;
  c+=(texture(uT,vUv+uPx).rgb+texture(uT,vUv-uPx).rgb+texture(uT,vUv+uPx*vec2(1.,-1.)).rgb+texture(uT,vUv-uPx*vec2(1.,-1.)).rgb)*2.;
  o=vec4(c/12.,1.);
}`;

export const POST_FS = `${HEAD}
in vec2 vUv; out vec4 o;
uniform sampler2D uScene,uBloom; uniform float uAspect,uFlash,uShock,uCA,uTime,uBloomAmt; uniform vec2 uC; uniform vec3 uTint;
float hash(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}
void main(){
  vec2 uv=vUv; vec2 d=(uv-(uC*.5+.5))*vec2(uAspect,1.); float r=length(d); vec2 dir=d/max(r,1e-4);
  // 터지는 순간 퍼지는 굴절 고리
  float R=uShock*1.5; float w=exp(-sq(clamp((r-R)*9.,-9.,9.)))*(1.-uShock)*step(.001,uShock);
  uv-=dir*w*.055/vec2(uAspect,1.);
  vec2 q=vUv-.5; vec2 ca=q*dot(q,q)*(uCA*.055+.004)+dir*w*.010;
  vec3 c=vec3(texture(uScene,uv+ca).r,texture(uScene,uv).g,texture(uScene,uv-ca).b);
  c+=texture(uBloom,uv).rgb*uBloomAmt;
  c+=mix(vec3(1.),uTint,.35)*w*.35;
  c=mix(c,vec3(1.)+uTint*.10,clamp(uFlash*(1.15-r*.35),0.,1.));
  vec3 x=max(c-.82,0.); c=min(c,.82)+x/(1.+x*2.6);           // 밝은 곳만 부드럽게 눌러 하얗게 날아가지 않게
  c=c*vec3(.955,1.,1.05)+vec3(0.,.006,.012);                 // 전체 색을 살짝 차갑게
  c*=1.-dot(q,q)*.10;
  c+=(hash(vUv*917.+fract(uTime))-.5)/255.*1.6;
  o=vec4(c,1.);
}`;
