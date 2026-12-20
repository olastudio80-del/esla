const fs = require('fs');
const path = require('path');
const { IOSConfig, withInfoPlist, withXcodeProject } = require('@expo/config-plugins');

/**
 * Будильник на iPhone (AlarmKit):
 * - текст системного вопроса «Разрешить будильники?» — без него AlarmKit
 *   не ставит ни одного будильника;
 * - файл с кнопками «Ichdim» и «позже» в самом приложении: iOS выполняет
 *   только намерения, описанные в приложении, а не в модуле.
 */
const INTENTS = 'EslaAlarmIntents.swift';

const DEFAULT_USAGE =
  'Dori ichish vaqtini budilnik kabi eslatish uchun: telefon qulflangan yoki ovozsiz boʻlsa ham jiringlaydi.';

function withAlarmInfoPlist(config, { usage }) {
  return withInfoPlist(config, (mod) => {
    mod.modResults.NSAlarmKitUsageDescription = usage;
    return mod;
  });
}

function withAlarmIntents(config) {
  return withXcodeProject(config, (mod) => {
    const projectName = mod.modRequest.projectName;
    const target = path.join(mod.modRequest.platformProjectRoot, projectName, INTENTS);
    fs.copyFileSync(path.join(__dirname, 'plugin', INTENTS), target);

    const project = mod.modResults;
    const relative = `${projectName}/${INTENTS}`;
    if (!project.hasFile(relative)) {
      IOSConfig.XcodeUtils.addBuildSourceFileToGroup({
        filepath: relative,
        groupName: projectName,
        project,
      });
    }
    return mod;
  });
}

module.exports = function withEslaAlarm(config, props = {}) {
  config = withAlarmInfoPlist(config, { usage: props.usage ?? DEFAULT_USAGE });
  return withAlarmIntents(config);
};
