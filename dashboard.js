const portalDialog = document.querySelector("#portal-dialog");

document.querySelectorAll("[data-portal]").forEach((link) => {
  link.addEventListener("click", (event) => {
    event.preventDefault();
    portalDialog.showModal();
  });
});

document.querySelector(".dialog-close").addEventListener("click", () => portalDialog.close());

portalDialog.addEventListener("click", (event) => {
  if (event.target === portalDialog) portalDialog.close();
});
