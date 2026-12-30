use serde_json::{json, Value};

#[derive(Debug, Default, PartialEq)]
pub struct Settings {
    pub model: Option<String>,
    pub effort: Option<String>,
    pub mode: Option<String>,
}

impl Settings {
    pub fn requests(&self) -> Vec<Value> {
        let model = self.model.as_ref();
        let effort = self.effort.as_ref();
        let mode = self.mode.as_ref();
        let requests = [
            // Its answer lists the models and slash commands.
            Some(json!({ "subtype": "initialize" })),
            model.map(|model| json!({ "subtype": "set_model", "model": model })),
            effort.map(|effort| {
                json!({ "subtype": "apply_flag_settings", "settings": { "effortLevel": effort } })
            }),
            mode.map(|mode| json!({ "subtype": "set_permission_mode", "mode": mode })),
            // Its answer says which model and effort really apply.
            Some(json!({ "subtype": "get_settings" })),
        ];
        requests
            .into_iter()
            .flatten()
            .map(|request| {
                let id = format!("setup-{}", request["subtype"].as_str().unwrap_or_default());
                json!({ "type": "control_request", "request_id": id, "request": request })
            })
            .collect()
    }

    // Keeps what the page changes, for when Claude has to be started again.
    pub fn note(&mut self, message: &Value) {
        let request = &message["request"];
        let text = |value: &Value| value.as_str().map(String::from);
        match request["subtype"].as_str() {
            Some("set_model") => self.model = text(&request["model"]),
            Some("set_permission_mode") => self.mode = text(&request["mode"]),
            Some("apply_flag_settings") => {
                if let Some(effort) = text(&request["settings"]["effortLevel"]) {
                    self.effort = Some(effort);
                }
            }
            _ => {}
        }
    }
}
