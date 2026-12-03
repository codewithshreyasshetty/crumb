try { var t = localStorage.getItem('crumb:theme'); if (t) document.documentElement.dataset.theme = t; } catch (e) {}
