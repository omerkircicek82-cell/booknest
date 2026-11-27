'use strict';
const major=Number(process.versions.node.split('.')[0]);
if(major<24){
  console.error('Book Nest için Node.js 24 veya üzeri gerekir. Mevcut sürüm: '+process.version+'. Ubuntu kurulum notlarındaki Node.js yükseltme adımını uygulayın.');
  process.exit(1);
}
try{
  const {DatabaseSync}=require('node:sqlite');
  if(typeof DatabaseSync!=='function')throw new Error('DatabaseSync bulunamadı.');
}catch(error){
  console.error('Node.js SQLite desteği yüklenemedi: '+error.message);
  process.exit(1);
}
console.log('Node.js '+process.version+' ve SQLite desteği hazır.');
