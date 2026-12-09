import { toast, type ToastContainerOptions, type ToastOptions } from "vue3-toastify";
import "vue3-toastify/dist/index.css";

export const toastContainerOptions: ToastContainerOptions = {
	theme: "dark",
	position: "bottom-right",
	autoClose: 5000,
	pauseOnFocusLoss: false,
	limit: 4,
};

const baseOptions: ToastOptions = { toastClassName: "flixer-toast" };

export const notify = {
	success: (message: string, options?: Pick<ToastOptions, "onClick" | "autoClose" | "clearOnUrlChange">) => toast.success(message, { ...baseOptions, ...options }),
	error: (message: string, error?: Error | undefined, options?: Pick<ToastOptions, "onClick" | "autoClose" | "clearOnUrlChange">) => toast.error(message, { ...baseOptions, autoClose: 8000, ...options }) && (import.meta.env.DEV && error ? console.error(error) : false),
	info: (message: string, options?: Pick<ToastOptions, "onClick" | "clearOnUrlChange">) => toast.info(message, { ...baseOptions, ...options }),
	message: (message: string, options?: Pick<ToastOptions, "onClick" | "clearOnUrlChange">) => toast.info(message, { ...baseOptions, toastClassName: "flixer-toast flixer-toast--message", ...options }),
};
