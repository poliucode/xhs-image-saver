const {
  withAndroidManifest,
  withMainActivity,
  withProjectBuildGradle,
} = require('expo/config-plugins');

function hasSendIntentFilter(intentFilters = []) {
  return intentFilters.some((filter) =>
    (filter.action || []).some(
      (action) => action?.$?.['android:name'] === 'android.intent.action.SEND'
    )
  );
}

const withAndroidShareIntentManifest = (config) =>
  withAndroidManifest(config, (modConfig) => {
    const mainApplication = modConfig.modResults.manifest.application?.[0];
    if (!mainApplication?.activity) {
      return modConfig;
    }

    const mainActivity = mainApplication.activity.find(
      (act) => act.$?.['android:name'] === '.MainActivity'
    );
    if (!mainActivity) {
      return modConfig;
    }

    mainActivity.$['android:launchMode'] = 'singleTask';
    mainActivity['intent-filter'] = mainActivity['intent-filter'] || [];

    if (!hasSendIntentFilter(mainActivity['intent-filter'])) {
      mainActivity['intent-filter'].push({
        action: [{ $: { 'android:name': 'android.intent.action.SEND' } }],
        category: [{ $: { 'android:name': 'android.intent.category.DEFAULT' } }],
        data: [{ $: { 'android:mimeType': 'text/plain' } }],
      });
    }

    return modConfig;
  });

const withAndroidShareIntentActivity = (config) =>
  withMainActivity(config, (modConfig) => {
    let src = modConfig.modResults.contents;

    if (!src.includes('import android.content.Intent')) {
      src = src.replace(
        'import android.os.Bundle',
        'import android.content.Intent\nimport android.net.Uri\nimport android.os.Bundle'
      );
    } else if (!src.includes('import android.net.Uri')) {
      src = src.replace(
        'import android.content.Intent',
        'import android.content.Intent\nimport android.net.Uri'
      );
    }

    if (!src.includes('private fun handleShareIntent(')) {
      src = src.replace(
        'super.onCreate(null)',
        'handleShareIntent(intent)\n    super.onCreate(null)'
      );

      const shareHelper = `
  private fun handleShareIntent(incomingIntent: Intent?) {
    if (incomingIntent?.action == Intent.ACTION_SEND && incomingIntent.type?.startsWith("text/") == true) {
      val sharedText = incomingIntent.getStringExtra(Intent.EXTRA_TEXT)
      if (!sharedText.isNullOrBlank()) {
        incomingIntent.action = Intent.ACTION_VIEW
        incomingIntent.data = Uri.parse("xhssaver://parse?input=" + Uri.encode(sharedText))
        setIntent(incomingIntent)
      }
    }
  }

  override fun onNewIntent(intent: Intent) {
    handleShareIntent(intent)
    super.onNewIntent(intent)
  }
`;
      const lastBraceIndex = src.lastIndexOf('}');
      if (lastBraceIndex !== -1) {
        src = `${src.slice(0, lastBraceIndex)}${shareHelper}\n}`;
      }
    }

    modConfig.modResults.contents = src;
    return modConfig;
  });

const withShortCxxStagingDir = (config) =>
  withProjectBuildGradle(config, (modConfig) => {
    const marker = '// short-cxx-staging-dir';
    if (!modConfig.modResults.contents.includes(marker)) {
      const hook = `${marker}
subprojects { sub ->
  sub.plugins.withId("com.android.library") {
    sub.android.externalNativeBuild.cmake.buildStagingDirectory = new File(rootProject.projectDir, "../../../.cxx/\${sub.name}").canonicalFile
  }
  sub.plugins.withId("com.android.application") {
    sub.android.externalNativeBuild.cmake.buildStagingDirectory = new File(rootProject.projectDir, "../../../.cxx/\${sub.name}").canonicalFile
  }
}

`;
      modConfig.modResults.contents = modConfig.modResults.contents.replace(
        'apply plugin: "expo-root-project"',
        `${hook}apply plugin: "expo-root-project"`
      );
    }
    return modConfig;
  });

module.exports = function withAndroidShareIntent(config) {
  config = withAndroidShareIntentManifest(config);
  config = withAndroidShareIntentActivity(config);
  config = withShortCxxStagingDir(config);
  return config;
};
