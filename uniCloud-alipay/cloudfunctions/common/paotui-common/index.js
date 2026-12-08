/**
 * 云函数公共模块入口
 */
module.exports = Object.assign(
  {},
  require('./lib/geo.js'),
  require('./lib/helper.js')
)
