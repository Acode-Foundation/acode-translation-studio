import plugin from "../plugin.json";
import { install, uninstall } from "./host";

if (window.acode) {
	acode.setPluginInit(plugin.id, async () => install());
	acode.setPluginUnmount(plugin.id, () => uninstall());
}
