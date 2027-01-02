#import <AppKit/AppKit.h>
#include <ApplicationServices/ApplicationServices.h>
#include <node_api.h>
#include <stdint.h>
#include <time.h>
#include <stdlib.h>
#include <unistd.h>

static CFMachPortRef tap;
static CFRunLoopSourceRef source;
static napi_threadsafe_function send_event;
static time_t last_activity;

// Only event kinds cross into JavaScript. Key codes, text and coordinates stay out of the app.
enum input_kind { keyboard = 1, mouse, activity };

static void fire_event(napi_env env, napi_value callback, void *context, void *data) {
    if (!env || !callback) return;
    napi_value receiver, event;
    napi_get_undefined(env, &receiver);
    napi_create_uint32(env, (uint32_t)(uintptr_t)data, &event);
    napi_call_function(env, receiver, callback, 1, &event, NULL);
}

static CGEventRef on_input(CGEventTapProxy proxy, CGEventType type, CGEventRef event, void *data) {
    if (type == kCGEventTapDisabledByTimeout || type == kCGEventTapDisabledByUserInput) {
        if (CGPreflightListenEventAccess()) CGEventTapEnable(tap, true);
        return event;
    }

    enum input_kind kind;
    if (type == kCGEventKeyDown && !CGEventGetIntegerValueField(event, kCGKeyboardEventAutorepeat)) {
        kind = keyboard;
    } else if (type == kCGEventLeftMouseDown || type == kCGEventRightMouseDown || type == kCGEventOtherMouseDown) {
        kind = mouse;
    } else {
        time_t now = time(NULL);
        if (now == last_activity) return event;
        last_activity = now;
        kind = activity;
    }

    napi_call_threadsafe_function(send_event, (void *)(uintptr_t)kind, napi_tsfn_nonblocking);
    return event;
}

static void remove_listener(void *data) {
    if (source) {
        CFRunLoopRemoveSource(CFRunLoopGetMain(), source, kCFRunLoopCommonModes);
        CFRelease(source);
        source = NULL;
    }
    if (tap) {
        CFMachPortInvalidate(tap);
        CFRelease(tap);
        tap = NULL;
    }
    if (send_event) {
        napi_release_threadsafe_function(send_event, napi_tsfn_abort);
        send_event = NULL;
    }
}

static napi_value stop(napi_env env, napi_callback_info info) {
    remove_listener(NULL);
    napi_value result;
    napi_get_undefined(env, &result);
    return result;
}

static napi_value start(napi_env env, napi_callback_info info) {
    napi_value result, callback, name;
    size_t argc = 1;
    napi_get_cb_info(env, info, &argc, &callback, NULL, NULL);
    napi_get_boolean(env, false, &result);
    if (!argc || tap || !CGPreflightListenEventAccess()) return result;

    CGEventMask mask = CGEventMaskBit(kCGEventKeyDown) |
        CGEventMaskBit(kCGEventLeftMouseDown) | CGEventMaskBit(kCGEventRightMouseDown) |
        CGEventMaskBit(kCGEventOtherMouseDown) | CGEventMaskBit(kCGEventMouseMoved) |
        CGEventMaskBit(kCGEventLeftMouseDragged) | CGEventMaskBit(kCGEventRightMouseDragged) |
        CGEventMaskBit(kCGEventOtherMouseDragged) | CGEventMaskBit(kCGEventScrollWheel);
    tap = CGEventTapCreate(kCGSessionEventTap, kCGTailAppendEventTap, kCGEventTapOptionListenOnly, mask, on_input, NULL);
    if (tap) source = CFMachPortCreateRunLoopSource(kCFAllocatorDefault, tap, 0);
    if (!source ||
        napi_create_string_utf8(env, "Heartbeat input monitor", NAPI_AUTO_LENGTH, &name) != napi_ok ||
        napi_create_threadsafe_function(env, callback, NULL, name, 1024, 1, NULL, NULL,
            NULL, fire_event, &send_event) != napi_ok) {
        remove_listener(NULL);
        return result;
    }

    napi_unref_threadsafe_function(env, send_event);
    last_activity = 0;
    CFRunLoopAddSource(CFRunLoopGetMain(), source, kCFRunLoopCommonModes);
    CGEventTapEnable(tap, true);
    napi_get_boolean(env, true, &result);
    return result;
}

static napi_value active(napi_env env, napi_callback_info info) {
    napi_value result;
    napi_get_boolean(env, tap && CGEventTapIsEnabled(tap), &result);
    return result;
}

static napi_value foreground_name(napi_env env, napi_callback_info info) {
    napi_value result;
    @autoreleasepool {
        NSString *name = NSWorkspace.sharedWorkspace.frontmostApplication.localizedName;
        if (name) napi_create_string_utf8(env, name.UTF8String, NAPI_AUTO_LENGTH, &result);
        else napi_get_null(env, &result);
    }
    return result;
}

// AX can stall on an unresponsive foreground process. Capture the PID on
// the main thread and perform the optional title lookup on the worker pool.
typedef struct {
    pid_t pid;
    CFStringRef title;
    napi_deferred deferred;
    napi_async_work work;
} TitleLookup;

static void read_title(napi_env env, void *data) {
    TitleLookup *lookup = data;
    if (!AXIsProcessTrusted()) return;
    AXUIElementRef app = AXUIElementCreateApplication(lookup->pid);
    CFTypeRef window = NULL;
    AXUIElementSetMessagingTimeout(app, 0.2);
    if (AXUIElementCopyAttributeValue(app, kAXFocusedWindowAttribute, &window) == kAXErrorSuccess) {
        AXUIElementSetMessagingTimeout((AXUIElementRef)window, 0.2);
        CFTypeRef value = NULL;
        if (AXUIElementCopyAttributeValue((AXUIElementRef)window, kAXTitleAttribute, &value) == kAXErrorSuccess) {
            if (CFGetTypeID(value) == CFStringGetTypeID()) lookup->title = value;
            else CFRelease(value);
        }
        CFRelease(window);
    }
    CFRelease(app);
}

static void return_title(napi_env env, napi_status status, void *data) {
    TitleLookup *lookup = data;
    @autoreleasepool {
        napi_value result;
        NSString *title = (NSString *)lookup->title;
        if (NSWorkspace.sharedWorkspace.frontmostApplication.processIdentifier != lookup->pid) title = nil;
        napi_create_string_utf8(env, title ? title.UTF8String : "", NAPI_AUTO_LENGTH, &result);
        napi_resolve_deferred(env, lookup->deferred, result);
    }
    if (lookup->title) CFRelease(lookup->title);
    napi_delete_async_work(env, lookup->work);
    free(lookup);
}

static napi_value foreground_title(napi_env env, napi_callback_info info) {
    TitleLookup *lookup = calloc(1, sizeof(TitleLookup));
    lookup->pid = NSWorkspace.sharedWorkspace.frontmostApplication.processIdentifier;
    napi_value promise, label;
    napi_create_promise(env, &lookup->deferred, &promise);
    napi_create_string_utf8(env, "Foreground title", NAPI_AUTO_LENGTH, &label);
    napi_create_async_work(env, NULL, label, read_title, return_title, lookup, &lookup->work);
    napi_queue_async_work(env, lookup->work);
    return promise;
}

// Quartz and Electron share the primary display's upper-left origin in points.
// Keep front-to-back order. No pixels, window names or owner names are read.
static napi_value window_bounds(napi_env env, napi_callback_info info) {
    napi_value result;
    napi_create_array(env, &result);
    uint32_t i = 0;
    @autoreleasepool {
        CFArrayRef list = CGWindowListCopyWindowInfo(kCGWindowListOptionOnScreenOnly |
            kCGWindowListExcludeDesktopElements, kCGNullWindowID);
        if (!list) return result;
        for (NSDictionary *window in (NSArray *)list) {
            if ([window[(id)kCGWindowLayer] intValue] != 0 ||
                [window[(id)kCGWindowOwnerPID] intValue] == getpid() ||
                [window[(id)kCGWindowAlpha] doubleValue] == 0) continue;
            CGRect rect;
            if (!CGRectMakeWithDictionaryRepresentation((CFDictionaryRef)window[(id)kCGWindowBounds], &rect)) continue;
            napi_value box;
            napi_create_object(env, &box);
            const char *keys[] = { "x", "y", "width", "height" };
            double values[] = { rect.origin.x, rect.origin.y, rect.size.width, rect.size.height };
            for (int j = 0; j < 4; j++) {
                napi_value value;
                napi_create_double(env, values[j], &value);
                napi_set_named_property(env, box, keys[j], value);
            }
            napi_set_element(env, result, i++, box);
        }
        CFRelease(list);
    }
    return result;
}

static napi_value init(napi_env env, napi_value exports) {
    napi_property_descriptor methods[] = {
        { .utf8name = "start", .method = start },
        { .utf8name = "stop", .method = stop },
        { .utf8name = "active", .method = active },
        { .utf8name = "foregroundTitle", .method = foreground_title },
        { .utf8name = "windowBounds", .method = window_bounds },
        { .utf8name = "foregroundName", .method = foreground_name },
    };
    napi_define_properties(env, exports, sizeof methods / sizeof methods[0], methods);
    napi_add_env_cleanup_hook(env, remove_listener, NULL);
    return exports;
}

NAPI_MODULE(NODE_GYP_MODULE_NAME, init)
