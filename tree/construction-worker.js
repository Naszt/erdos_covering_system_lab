'use strict';
let kernel;
self.onmessage=async event=>{
  try {
    kernel ||= import('./construction-view.mjs?v=20260908b').then(m=>m.default());
    const result=JSON.parse((await kernel).parseConstruction(event.data.source));
    self.postMessage(result);
  } catch(error) {self.postMessage({ok:false,error:error.message});}
};
