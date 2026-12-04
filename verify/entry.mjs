// 核验入口：先装 localStorage 垫片，再载入打包后的端到端用例。
import './localStorage-shim.js'
import './.build/e2e-w09.mjs'
