// Dream House models (tools/blender/models.py) ship as .glb assets, the 3D world (tools/art) as packed .bin files.
const { getDefaultConfig } = require('expo/metro-config');

const config = getDefaultConfig(__dirname);
config.resolver.assetExts.push('glb', 'bin');

module.exports = config;
