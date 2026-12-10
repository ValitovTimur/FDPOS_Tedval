# Источники и инструменты

Все пути отсчитываются от корня проекта. `local/downloads/` содержит оригинальные архивы, `local/tools/` — распакованные исполняемые файлы. Готовая рабочая папка позволяет собирать ISO и проверять экран без сети. В Git хранятся собственные исходники, сценарии, руководство и контрольные кадры. Каталоги `local/` и `build/` локальные.

## Файлы релиза v0.1.9

| Файл | Происхождение и применение |
| --- | --- |
| `FDPOS_Tedval_v0_1_9.iso` | Установочный образ из `build/math/flash/`. Код модификации собирается из этого репозитория поверх FNIRSI 20250619 |
| `DPOS350P-FNIRSI-2025619.iso` | Исходный образ из заводского архива. Проверенная копия для отката находится в `local/stock/` |
| [FDPOS_Tedval_v0.1.9_RU.pdf](FDPOS_Tedval_v0.1.9_RU.pdf) | Руководство по установке, управлению Math и записи формы для генератора. Иллюстрации взяты из симулятора проекта |

Файлы для установки и отката приложены к выпуску в **Assets**. В таблице проверки приведены полные SHA-256 обоих образов. [Релиз](https://github.com/ValitovTimur/FDPOS_Tedval/releases/tag/v0.1.9) · [Контрольные суммы](firmware.md#сборка)

## Как пересобрать руководство и материалы выпуска

Редактируемый макет, подписи и указатели находятся в [tools/guide-ru.html](../tools/guide-ru.html). Иллюстрации берутся из [docs/evidence/](evidence/). Для подготовки PDF сценарий [tools/build-guide.cjs](../tools/build-guide.cjs) использует проектные Node.js, Playwright и Edge из `local/tools/simulator/`. Для пересборки руководства v0.1.9 выполните команду в рабочей копии соответствующего тега. Сценарий сверяет версию макета с `firmware.json`.

```powershell
.\local\tools\simulator\node\node.exe tools/build-guide.cjs
```

Для визуальной проверки страниц в проект скопирован Poppler 26.11.0 для Windows x64 из комплекта Codex. В `local/tools/poppler-26.11.0/Library/bin/` лежат `pdfinfo.exe` для проверки страниц и оглавления и `pdftoppm.exe` для рендеринга в PNG. Ревизия пакета указана в `local/tools/poppler-26.11.0/manifest.json`, SHA-256 `pdftoppm.exe` равен `c4c5667043209dc26eeb511f83efd8eb11fe789b654e913e8f33ef59c50def01`. [Проект Poppler](https://poppler.freedesktop.org/)

Сценарий записывает `docs/FDPOS_Tedval_v0.1.9_RU.pdf`. Текст страницы выпуска хранится в [docs/releases/v0.1.9.md](releases/v0.1.9.md). В GitHub Releases к тегу `v0.1.9` прикладываются готовый PDF, установочный ISO и заводской ISO для отката.

## Прошивки и симулятор

| Материал | Где лежит и для чего нужен | Откуда получен |
| --- | --- | --- |
| Заводская FNIRSI 20250619 | `local/downloads/DPOS350P_Firmware_file.zip` → `local/stock/DPOS350P-FNIRSI-2025619.iso`. Образ даёт оригинальные графические ресурсы и данные при побайтовой пересборке. По нему сверяется результат | [Архив FNIRSI](https://cdn.shopify.com/s/files/1/0694/8310/2426/files/DPOS350P_Firmware_file.zip) · [каталог производителя](https://www.fnirsi.com/pages/manuals-firmwares) |
| Набор сообщества R21 | `local/downloads/DPOS350P-PS-081226-R21-Full.zip` → `local/simulator/DPOS350P-JS-0.7.23-R21.html`. Нужен браузерный симулятор и его модель экрана. Встроенный в HTML образ — R21, для нашего теста явно выбирается пересобранный ISO | [Сообщение с вложением на EEVblog](https://www.eevblog.com/forum/testgear/fnirsi-dpos350p-reverse-engineering-custom-firmware/msg6421857/) · [скачать вложение](https://www.eevblog.com/forum/testgear/fnirsi-dpos350p-reverse-engineering-custom-firmware/?action=dlattach;attach=3000779) |
| Рабочий симулятор Math | `local/simulator/FDPOS_Tedval.html`. Содержит текущий ISO. Модель виртуального АЦП публикует данные обоих каналов одного захвата и запоминает масштаб, ноль и положение по времени на STOP. В Zoom модель CH1/CH2 использует единую запись, временные окна и геометрию штатной прошивки. Модель виртуального АЦП заполняет активные сегменты записи по их штатным дескрипторам. Оба канала получают общий момент триггера в каждом сегменте. Для удержания CH модель сенсора передаёт дополнительный отсчёт неподвижного пальца. Длительность жеста, выбранный канал, масштаб и отрисовку определяет ARM-код образа. Пять секторов настроек и выбор стартового профиля сохраняются в локальном хранилище браузера | Получается из проверенного HTML R21 и собранного ISO командой [build-simulator.py](../tools/build-simulator.py) с [моделью сегментов АЦП](../tools/simulator-capture.js) и [моделью отображения Zoom](../tools/simulator-zoom.js) |
| Виртуальная SD-карта | Карта объёмом 64 МиБ для автономного симулятора. Прошивка форматирует её в FAT и сама создаёт каталоги и файлы захвата. Записанные сектора хранятся в IndexedDB браузера, база `FDPOS_Tedval.20250619.SD`. Для повторного открытия записей используйте тот же HTML и профиль браузера | [Модель блочного устройства](../tools/simulator-sd.js) |
| Карта функций и ассемблер FNIRSI 20250619 | `local/upstream/dpos350p-decomp/`. Самостоятельный Git-клон. Из него берутся `asm/`, сценарий компоновки, описания блоков данных, распаковщик и упаковщик ISO. Каталоги `nonmatching/` и `docs/` помогают восстановить поведение меню | [Исходники на проверенной ревизии 14c4cbe](https://github.com/dev-marcos/dpos350p-decomp/tree/14c4cbec6ed654df7c834a49539a4da9f4434f11) |

| Файл | Проверенный SHA-256 |
| --- | --- |
| ZIP FNIRSI | `d7af49078ad990c9a0a5488e259026f56062bc94555975e64bcab1ba41c92b53` |
| Заводской ISO, включая копию в `Rollback/FNIRSI/` комплекта R21 | `6635ddd661fa6aa6a36672c1428e74d0f78913a24fd5a425cebedff0acefd58c` |
| ZIP R21 | `763dc81ef6ad3f753cbfa542d2791d5e550f4f3c334de724fe2b301cfa188876` |
| HTML-симулятор | `0ff97fad50c4703c407dd534f4ea766915b3d499359459123d18fd28f1f917bb` |

В новом клоне положить два ZIP под указанными именами в `local/downloads/` и запустить `.\tools\setup-inputs.ps1`. Скрипт проверяет архивы, извлекает ISO и HTML и проверяет каждый из них. В уже подготовленной папке та же команда сверяет существующие копии.

## Индикация АКБ

Шкала заряда сверена по двум материалам из `local/downloads/DPOS350P-PS-081226-R21-Full.zip`. В нативном модуле DPC1 таблица лежит по адресу `0x4306266C`. Тот же ряд напряжений и интерполяция видны в функции `scopeReadouts` распакованного `local/simulator/DPOS350P-JS-0.7.23-R21.html`. SHA-256 проверенного образа R21 — `02127d79348ee1b975e0c59f1816f69bd253e5ee9d7b43f40eaf4c9250a0f20c`. [Комплект R21 с вложением](https://www.eevblog.com/forum/testgear/fnirsi-dpos350p-reverse-engineering-custom-firmware/msg6421857/)

В `local/upstream/dpos350p-decomp/` заводские функции `0x4004A448` и `0x4004A2D0` описывают чтение и усреднение LRADC, пересчёт в милливольты и пороги штатного индикатора. Модификация использует заводскую калибровку и берёт оценку процентов из R21. [Опрос АЦП](https://github.com/dev-marcos/dpos350p-decomp/blob/14c4cbec6ed654df7c834a49539a4da9f4434f11/nonmatching/platform/func_4004a448.c) · [Преобразование напряжения](https://github.com/dev-marcos/dpos350p-decomp/blob/14c4cbec6ed654df7c834a49539a4da9f4434f11/nonmatching/platform/func_4004a2d0.c)

## Средства сборки под Windows x64

| Поставка | Размещение и назначение | Загрузка |
| --- | --- | --- |
| Arm GNU Toolchain 15.2.Rel1, GCC и GNU Binutils 2.45.1 | `local/tools/arm-gnu-15.2.rel1/bin/`. Драйвер `gcc` и `libexec/gcc/arm-none-eabi/15.2.1/cc1.exe` собирают вычислительную часть Math из C. Используются `as`, `ld` и `objcopy` для получения ARM-кода и образа приложения. `nm`, `objdump`, `readelf` и `size` служат для проверки компоновки | [Архив Arm](https://armkeil.blob.core.windows.net/developer/files/downloads/gnu/15.2.rel1/binrel/arm-gnu-toolchain-15.2.rel1-mingw-w64-x86_64-arm-none-eabi.zip) |
| CPython 3.13.5, embeddable x64 | `local/tools/python-3.13.5/python.exe`. Выполняет сборку, упаковку и проверку образа | [Архив Python](https://www.python.org/ftp/python/3.13.5/python-3.13.5-embed-amd64.zip) |
| Capstone 5.0.7 x64 | `local/tools/python-3.13.5/capstone/`. Оригинальный скрипт `split.py` импортирует библиотеку при запуске, включая извлечение данных | [Готовый пакет PyPI](https://files.pythonhosted.org/packages/70/39/2138d890a8e827636b9de9924fbc8527fe83e38b6d26605b30ac55e30ebe/capstone-5.0.7-py3-none-win_amd64.whl) |

Архивы этих трёх поставок находятся в `local/downloads/`. Команда `.\tools\setup-build.ps1` проверяет их SHA-256, распаковывает инструменты и сверяет ревизию стороннего клона. При подготовке нового рабочего места используются Git, PowerShell и системный curl. Переход на другую ревизию декомпиляции требует обновить закреплённый коммит в скрипте и заново подтвердить штатный ISO. Наши изменения хранятся отдельно в `src/`. [Версии, SHA-256 и сценарий подготовки](../tools/setup-build.ps1)

## Проверка экрана

| Поставка | Как используется |
| --- | --- |
| Node.js 24.22.3 x64 | `local/tools/simulator/node/node.exe` запускает тест. Используется официальный Windows x64 бинарник из `local/downloads/simulator/`. [Официальная поставка Node](https://nodejs.org/dist/v24.22.3/win-x64/node.exe) |
| Playwright Core 1.62.1 | `local/tools/simulator/playwright-core/` управляет браузером, загружает внешний ISO, выполняет касания и читает кадр LCD. Точный пакет `.tgz` сохранён в `local/downloads/simulator/`. [Поставка npm](https://registry.npmjs.org/playwright-core/-/playwright-core-1.62.1.tgz) |
| Microsoft Edge 158.0.4370.61 x64 | `local/tools/simulator/edge/` содержит файлы браузера из установленной поставки. Тест использует отдельный сеанс для симулятора. [Поставка Microsoft](https://msedge.sf.dl.delivery.mp.microsoft.com/filestreamingservice/files/c59768fe-8477-4787-8fcb-db3a04d957d3/MicrosoftEdgeEnterpriseX64.msi) |

[Запуск симулятора и подготовка стенда](simulator.md) · [Сборка и результаты](firmware.md)
