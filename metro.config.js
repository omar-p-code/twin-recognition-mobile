const { getDefaultConfig } = require('expo/metro-config');

const config = getDefaultConfig(__dirname);

// Add .tflite to asset extensions
config.resolver.assetExts.push('tflite');
config.resolver.assetExts.push('pt');
config.resolver.assetExts.push('onnx');

module.exports = config;