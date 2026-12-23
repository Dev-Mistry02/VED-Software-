import axios from "axios";

const api = axios.create({
  baseURL: import.meta.env.VITE_API_URL
    ?? import.meta.env.VITE_API_BASE_URL
    ?? "",
});

api.interceptors.response.use(
  (response) => response,
  (error) => {
    if (axios.isAxiosError(error)) {
      if (!error.response) {
        return Promise.reject(new Error("Unable to reach the clinic backend. Check your connection and try again."));
      }
      const requestError = new Error(
        error.response.data?.message ||
          error.response.data?.error ||
          "Something went wrong. Please try again.",
      );
      requestError.status = error.response.status;
      return Promise.reject(requestError);
    }
    return Promise.reject(error);
  },
);

export default api;
