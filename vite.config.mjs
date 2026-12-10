import {defineConfig,loadEnv} from 'vite';
import {normalizeApiBase} from './src/api-base.js';

export default defineConfig(({mode})=>{
 const env=loadEnv(mode,process.cwd(),'');
 normalizeApiBase(env.VITE_API_BASE_URL);
 const target=env.API_PROXY_TARGET;
 return {server:target?{proxy:{'/api':{target,changeOrigin:false}}}:{}};
});
