#import <AppKit/AppKit.h>
#include <ApplicationServices/ApplicationServices.h>
#include <node_api.h>
#include <stdint.h>
#include <time.h>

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

static napi_value init(napi_env env, napi_value exports) {
    napi_property_descriptor methods[] = {
        { .utf8name = "start", .method = start },
        { .utf8name = "stop", .method = stop },
        { .utf8name = "active", .method = active },
        { .utf8name = "foregroundName", .method = foreground_name },
    };
    napi_define_properties(env, exports, sizeof methods / sizeof methods[0], methods);
    napi_add_env_cleanup_hook(env, remove_listener, NULL);
    return exports;
}

NAPI_MODULE(NODE_GYP_MODULE_NAME, init)
