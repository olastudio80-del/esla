Pod::Spec.new do |s|
  s.name           = 'EslaAlarm'
  s.version        = '1.0.0'
  s.summary        = 'Будильник о приёме лекарства (AlarmKit)'
  s.description    = 'Будильник о приёме лекарства: звонок поверх блокировки до ответа'
  s.license        = 'MIT'
  s.author         = 'esla'
  s.homepage       = 'https://github.com/olastudio80-del/esla'
  s.platforms      = { :ios => '16.4' }
  s.source         = { git: '' }
  s.static_framework = true

  s.dependency 'ExpoModulesCore'

  # AlarmKit есть только с iOS 26. Слабая связка: на старой iOS приложение
  # запускается, а будильник просто недоступен.
  s.weak_frameworks = 'AlarmKit'

  s.source_files = '**/*.swift'
  s.pod_target_xcconfig = {
    'DEFINES_MODULE' => 'YES',
    'SWIFT_COMPILATION_MODE' => 'wholemodule'
  }
end
