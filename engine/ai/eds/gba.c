// The least of libmgba that a script needs to drive a GBA game without a window: run frames, press buttons, read and
// write memory, save states, and take the picture.
// flags.h comes first because the layout of mCore depends on the options the library was built with.
#include <mgba/flags.h>
// Homebrew's flags.h leaves this out although the library is built with it. Without it mCore is too small here, every
// function pointer is read from the wrong place and opening a game crashes.
#define ENABLE_DIRECTORIES

#include <mgba/core/core.h>
#include <mgba/core/log.h>
#include <mgba/gba/core.h>
#include <mgba-util/vfs.h>

#include <fcntl.h>

static struct mCore* core;
static mColor video[256 * 224];

static void quiet(struct mLogger* logger, int category, enum mLogLevel level, const char* format, va_list args) {
	(void) logger; (void) category; (void) level; (void) format; (void) args;
}

static struct mLogger logger = { .log = quiet };

int gba_open(const char* path) {
	mLogSetDefaultLogger(&logger);
	core = GBACoreCreate();
	if (!core || !core->init(core)) {
		return 0;
	}
	mCoreInitConfig(core, NULL);
	core->setVideoBuffer(core, video, 256);
	// No save file is loaded, so what the game saves stays in memory.
	struct VFile* rom = VFileOpen(path, O_RDONLY);
	if (!rom || !core->loadROM(core, rom)) {
		return 0;
	}
	core->reset(core);
	return 1;
}

void gba_run(int keys, int frames) {
	core->setKeys(core, keys);
	while (frames-- > 0) {
		core->runFrame(core);
	}
}

uint32_t gba_read8(uint32_t address) { return core->busRead8(core, address); }
void gba_write8(uint32_t address, uint8_t value) { core->busWrite8(core, address, value); }
size_t gba_state_size(void) { return core->stateSize(core); }
int gba_save(void* state) { return core->saveState(core, state); }
int gba_load(const void* state) { return core->loadState(core, state); }
const void* gba_video(void) { return video; }
