// plugins/withOnnxRuntimeAndroid.js
const { withMainApplication } = require('@expo/config-plugins');

module.exports = function withOnnxRuntimeAndroid(config) {
   return withMainApplication(config, (config) => {
      const mainApplication = config.modResults;
      let contents = mainApplication.contents;

      // Add the import statement if not present
      if (!contents.includes('import ai.onnxruntime.reactnative.OnnxruntimePackage;')) {
         const importStatement = 'import ai.onnxruntime.reactnative.OnnxruntimePackage;\n';

         // Find the package declaration and add import after it
         const packageRegex = /(package .*;\n)/;
         if (packageRegex.test(contents)) {
            contents = contents.replace(packageRegex, `$1${importStatement}`);
         }
      }

      // Add the package to getPackages() method
      if (!contents.includes('OnnxruntimePackage()')) {
         // Look for the getPackages method with apply block
         const getPackagesRegex = /(override fun getPackages\(\): List<ReactPackage>\s*=\s*PackageList\(this\)\.packages\.apply\s*\{)/;
         if (getPackagesRegex.test(contents)) {
            contents = contents.replace(getPackagesRegex, `$1\n            add(OnnxruntimePackage())`);
         } else {
            // Alternative pattern for newer Expo versions
            const alternativeRegex = /(return\s+PackageList\(this\)\.packages)/;
            if (alternativeRegex.test(contents)) {
               contents = contents.replace(alternativeRegex, 'return PackageList(this).packages + listOf(OnnxruntimePackage())');
            }
         }
      }

      mainApplication.contents = contents;
      return config;
   });
};