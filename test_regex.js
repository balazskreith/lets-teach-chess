const TAG_REGEX = /^[a-zA-Z0-9_\-]{1,50}$/;
const themes = ["mateIn1", "Mate in 1", "King Side Attack", "underpromotion"];
themes.forEach(t => {
    console.log(`"${t}": ${TAG_REGEX.test(t)}`);
});
