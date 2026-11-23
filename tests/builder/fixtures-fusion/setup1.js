/* The fifth independent review's setup (point 1), evaluated in the builder page by fusion_fixes_test.js M7: one preset « Mineur »
   (mode minor: a memory lived at 10; minor-noage: no age anywhere), memories « Nuit » (explicit, nude), « Bain » (nude picture), « Chat »
   (flagged mentions:sexual, with its transcript); psyche « Peau » (nude picture), « Rage » (dangerous), « Trouble » (inappropriate). */
(([b64,mode])=>{go("presets");const P=S.presets;P.default.label="Base";
 const png=()=>new Blob([Uint8Array.from(atob(b64),c=>c.charCodeAt(0))],{type:"image/png"});
 const mem=(kind,label,age,extra,pic,nud)=>{memNew(kind);const vid=Object.keys(S.memories).pop();const m=S.memories[vid];m.label=label;m.node.gist.fr="TXT-"+label+".";if(age!=null){m.node.when={age:{value:age}};m.age=age}m.node.who=[{identity:"self",shown:true}];Object.assign(m.node,extra||{});if(nud)m.nudity=true;
   if(pic){const pth="elements/memories/"+vid+"/a.png";S.memFiles.set(pth,png());m.media=[{id:"mm-"+vid,path:pth,mediaType:"image/png",age:age}]}return vid};
 const psy=(label,extra,pic,nud)=>{const vid=psyNew("value");const n=S.psyche[vid];n.label=label;if(pic){n.node.when={age:{value:29}};n.age=29;n.node.who=[{identity:"self",shown:true}]}n.node.gist={fr:"TXT-"+label+"."};Object.assign(n.node,extra||{});if(nud)n.nudity=true;
   if(pic){const pth="elements/psyche/"+vid+"/a.png";S.memFiles.set(pth,png());n.media=[{id:"pm-"+vid,path:pth,mediaType:"image/png",age:29}]}return vid};
 if(/^minor/.test(mode))presetAgeChoose("default","minor");
 else if(mode==="typed15"){ageTouched("default");P.default.age_override=15;delete P.default._ageless;P.default._ageBasis="declared"}
 else if(mode==="adult")presetAgeChoose("default","adult");
 renderPresets();
 const o={};
 o.ecole=mem("moment","Ecole",/noage/.test(mode)?null:10);if(/noage/.test(mode))delete S.memories[o.ecole].node.who;
 o.nuit=mem("moment","Nuit",26,{explicit:"intimate"},false,true);
 o.bain=mem("moment","Bain",27,{},true,true);
 o.chat=mem("moment","Chat",28,{tags:["mentions:sexual"]});
 {const tr="---\\ncof_transcript: 1\\nsource: import:sillytavern/jsonl\\ncharacter: Iris Vale\\nuser_persona: Sam\\n---\\n\\n## 1 · Iris Vale · undated\\n> TXT-Chat line one about the kitten.\\n\\n## 2 · Sam · undated\\n> Then we wait.\\n";const pth="elements/memories/"+o.chat+"/chat-1.md";S.memFiles.set(pth,new Blob([tr],{type:"text/markdown"}));S.memories[o.chat].media=[{id:"mc-"+o.chat,path:pth,mediaType:"text/markdown"}]}
 o.calme=psy("Calme");
 o.peau=psy("Peau",{},true,true);
 o.rage=psy("Rage",{risk:"dangerous"});
 o.trouble=psy("Trouble",{risk:"inappropriate"});
 renderPresets();return o})