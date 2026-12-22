// The version follows the actual compiled engine, not the source game's version.
const VERSION: &str = env!("CARGO_PKG_VERSION");
const BUILD_LABEL: &str = match option_env!("NELASER_BUILD_LABEL") {
    Some(value) => value,
    None => "",
};

#[no_mangle]
pub extern "C" fn nelaser_version_ptr() -> *const u8 { VERSION.as_ptr() }
#[no_mangle]
pub extern "C" fn nelaser_version_len() -> usize { VERSION.len() }
#[no_mangle]
pub extern "C" fn nelaser_build_label_ptr() -> *const u8 { BUILD_LABEL.as_ptr() }
#[no_mangle]
pub extern "C" fn nelaser_build_label_len() -> usize { BUILD_LABEL.len() }
