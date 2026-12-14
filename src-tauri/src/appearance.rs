// DWM's standard ROUND corners are system-sized. AppKit accepts an explicit radius.
const WINDOW_RADIUS: u8 = if cfg!(windows) { 8 } else { 24 };

#[derive(serde::Serialize)]
pub struct Material {
    mode: &'static str,
    radius: u8,
}

#[cfg(target_os = "macos")]
fn apply(window: &tauri::WebviewWindow, reduce: bool, clear: bool) -> Result<&'static str, String> {
    use objc2::{msg_send, runtime::AnyClass, MainThreadMarker};
    use objc2_app_kit::{
        NSAppearance, NSAppearanceCustomization, NSAppearanceNameDarkAqua,
        NSAutoresizingMaskOptions as Mask, NSColor, NSGlassEffectView, NSGlassEffectViewStyle,
        NSWindow, NSWindowOrderingMode, NSWorkspace,
    };
    use window_vibrancy::{
        apply_vibrancy, clear_vibrancy, NSVisualEffectMaterial, NSVisualEffectState,
    };

    let mtm = MainThreadMarker::new().ok_or("Expected AppKit main thread")?;
    let ptr = window.ns_window().map_err(|e| e.to_string())?;
    // Tauri owns the NSWindow for the duration of this main-thread callback.
    let native = unsafe { &*ptr.cast::<NSWindow>() };
    let content = native.contentView().ok_or("Missing window content")?;
    let dark = NSAppearance::appearanceNamed(unsafe { NSAppearanceNameDarkAqua });
    native.setAppearance(dark.as_deref());
    native.setHasShadow(true);
    let radius = f64::from(WINDOW_RADIUS);
    content.setWantsLayer(true);
    let layer = content.layer().ok_or("Missing content layer")?;
    layer.setCornerRadius(radius);
    layer.setMasksToBounds(true);

    let workspace = NSWorkspace::sharedWorkspace();
    let system_reduce: bool =
        unsafe { msg_send![&*workspace, accessibilityDisplayShouldReduceTransparency] };
    let contrast: bool =
        unsafe { msg_send![&*workspace, accessibilityDisplayShouldIncreaseContrast] };
    let solid = reduce || system_reduce || contrast;
    let mut mode = "solid";
    if AnyClass::get(c"NSGlassEffectView").is_some() {
        // Only inspect direct children. The webview stays a sibling above our glass.
        let existing = content
            .subviews()
            .iter()
            .find_map(|view| view.downcast::<NSGlassEffectView>().ok());
        if solid {
            if let Some(view) = existing {
                view.removeFromSuperview();
            }
        } else {
            let glass = existing.unwrap_or_else(|| {
                let view = NSGlassEffectView::initWithFrame(mtm.alloc(), content.bounds());
                view.setAutoresizingMask(Mask::ViewWidthSizable | Mask::ViewHeightSizable);
                content.addSubview_positioned_relativeTo(&view, NSWindowOrderingMode::Below, None);
                view
            });
            glass.setStyle(if clear {
                NSGlassEffectViewStyle::Clear
            } else {
                NSGlassEffectViewStyle::Regular
            });
            glass.setCornerRadius(radius);
            let tint = NSColor::colorWithSRGBRed_green_blue_alpha(
                12. / 255.,
                19. / 255.,
                30. / 255.,
                if clear { 0.62 } else { 0.36 },
            );
            glass.setTintColor(Some(&tint));
            mode = "glass";
        }
    } else {
        let _ = clear_vibrancy(window);
        if !solid
            && apply_vibrancy(
                window,
                NSVisualEffectMaterial::HudWindow,
                Some(NSVisualEffectState::Active),
                Some(radius),
            )
            .is_ok()
        {
            mode = "vibrancy";
        }
    }
    native.invalidateShadow();
    Ok(mode)
}

#[cfg(windows)]
fn apply(window: &tauri::WebviewWindow, reduce: bool, _: bool) -> Result<&'static str, String> {
    use windows_sys::{
        core::w,
        Win32::{
            Graphics::Dwm::{DwmSetWindowAttribute, DWMWA_WINDOW_CORNER_PREFERENCE, DWMWCP_ROUND},
            System::Registry::{RegGetValueW, HKEY_CURRENT_USER, RRF_RT_REG_DWORD},
            UI::{
                Accessibility::{HCF_HIGHCONTRASTON, HIGHCONTRASTW},
                WindowsAndMessaging::{SystemParametersInfoW, SPI_GETHIGHCONTRAST},
            },
        },
    };
    let hwnd = window.hwnd().map_err(|e| e.to_string())?;
    let mut contrast = HIGHCONTRASTW {
        cbSize: size_of::<HIGHCONTRASTW>() as u32,
        ..Default::default()
    };
    let mut enabled = 0u32;
    let mut size = size_of::<u32>() as u32;
    // All pointers reference live Win32 values of the indicated size. Windows 10
    // rejects the corner attribute. Fail closed on inaccessible system settings.
    let allowed = unsafe {
        DwmSetWindowAttribute(
            hwnd.0,
            DWMWA_WINDOW_CORNER_PREFERENCE as u32,
            (&DWMWCP_ROUND as *const i32).cast(),
            size,
        ) >= 0
            && !reduce
            && SystemParametersInfoW(
                SPI_GETHIGHCONTRAST,
                contrast.cbSize,
                (&raw mut contrast).cast(),
                0,
            ) != 0
            && contrast.dwFlags & HCF_HIGHCONTRASTON == 0
            && RegGetValueW(
                HKEY_CURRENT_USER,
                w!("Software\\Microsoft\\Windows\\CurrentVersion\\Themes\\Personalize"),
                w!("EnableTransparency"),
                RRF_RT_REG_DWORD,
                std::ptr::null_mut(),
                (&raw mut enabled).cast(),
                &mut size,
            ) == 0
            && enabled == 1
    };
    if allowed && window_vibrancy::apply_mica(window, Some(true)).is_ok() {
        Ok("mica")
    } else {
        let _ = window_vibrancy::clear_mica(window);
        Ok("solid")
    }
}

#[cfg(not(any(target_os = "macos", windows)))]
fn apply(_: &tauri::WebviewWindow, _: bool, _: bool) -> Result<&'static str, String> {
    Ok("solid")
}

#[tauri::command]
pub async fn set_window_material(
    window: tauri::WebviewWindow,
    reduce_transparency: bool,
    clear: bool,
) -> Result<Material, String> {
    let (sender, mut receiver) = tauri::async_runtime::channel(1);
    let target = window.clone();
    window
        .run_on_main_thread(move || {
            let _ = sender.try_send(apply(&target, reduce_transparency, clear));
        })
        .map_err(|e| e.to_string())?;
    let mode = receiver
        .recv()
        .await
        .ok_or("Material update interrupted")??;
    Ok(Material {
        mode,
        radius: WINDOW_RADIUS,
    })
}
