const fs = require('fs');
const parser = require('@babel/parser');
const traverse = require('@babel/traverse').default;

function extractRoutes(filePath) {
    const code = fs.readFileSync(filePath, 'utf-8');

    const ast = parser.parse(code, {
        sourceType: 'module'
    });

    const routes = [];

    traverse(ast, {
        CallExpression(path) {
            const callee = path.node.callee;

            if (
                callee.type === 'MemberExpression' &&
                ['get', 'post', 'put', 'delete'].includes(callee.property.name)
            ) {
                routes.push({
                    method: callee.property.name.value,
                    path: path.node.arguments[0]?.value
                });
            }
        }
    });

    return routes;
}

module.exports = { extractRoutes };