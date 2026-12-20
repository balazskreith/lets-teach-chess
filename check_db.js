const { connectToDatabase } = require('./src/services/mongodb');

async function checkDb() {
    try {
        const { db } = await connectToDatabase();
        const collection = db.collection('puzzles');
        const doc = await collection.findOne({ themes: { $exists: true, $not: { $size: 0 } } });
        console.log('Sample document with themes:');
        console.log(JSON.stringify(doc, null, 2));
        
        const distinctThemes = await collection.distinct('themes');
        console.log('Distinct themes:');
        console.log(JSON.stringify(distinctThemes, null, 2));
    } catch (err) {
        console.error(err);
    } finally {
        process.exit();
    }
}

checkDb();
