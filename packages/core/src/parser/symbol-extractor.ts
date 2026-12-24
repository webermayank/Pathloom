import type { SyntaxNode } from 'web-tree-sitter';
import { getNodeLocation, makeStableId } from './ast-utils.js';
import type { ExtractedRelationship, ExtractedSymbol, SymbolKind } from './types.js';

export interface SymbolExtractionResult {
  readonly symbols: readonly ExtractedSymbol[];
  readonly relationships: readonly ExtractedRelationship[];
}

export function extractSymbolsAndRelationships(
  rootNode: SyntaxNode,
  filePath: string,
  exportedLocalNames: ReadonlySet<string> = new Set(),
): SymbolExtractionResult {
  const symbols: ExtractedSymbol[] = [];
  const relationships: ExtractedRelationship[] = [];

  function addSymbol(
    kind: SymbolKind,
    name: string,
    node: SyntaxNode,
    parentId: string | null,
    isExported: boolean,
  ): ExtractedSymbol {
    const location = getNodeLocation(node);
    const id = makeStableId('sym', filePath, `${kind}:${name}`, location);
    const symbol: ExtractedSymbol = {
      id,
      kind,
      name,
      filePath,
      location,
      parentId,
      isExported: isExported || (parentId === null && exportedLocalNames.has(name)),
    };
    symbols.push(symbol);
    return symbol;
  }

  function visitNode(node: SyntaxNode, parentId: string | null, isExportContext: boolean): void {
    switch (node.type) {
      case 'export_statement': {
        for (const child of node.namedChildren) {
          visitNode(child, parentId, true);
        }
        return;
      }

      case 'function_declaration':
      case 'generator_function_declaration': {
        const nameNode = node.childForFieldName('name');
        const name = nameNode?.text ?? '<anonymous>';
        const fnSym = addSymbol('function', name, node, parentId, isExportContext);
        const body = node.childForFieldName('body');
        if (body) {
          visitChildren(body, fnSym.id);
        }
        return;
      }

      case 'lexical_declaration':
      case 'variable_declaration': {
        for (const child of node.namedChildren) {
          if (child.type !== 'variable_declarator') {
            continue;
          }
          const nameNode = child.childForFieldName('name');
          const valueNode = child.childForFieldName('value');
          if (!nameNode) {
            continue;
          }

          if (valueNode?.type === 'arrow_function') {
            const sym = addSymbol(
              'arrow_function',
              nameNode.text,
              child,
              parentId,
              isExportContext,
            );
            const body = valueNode.childForFieldName('body');
            if (body) {
              visitChildren(body, sym.id);
            }
          } else {
            const varNames = extractBindingNames(nameNode);
            for (const varName of varNames) {
              addSymbol('variable', varName, child, parentId, isExportContext);
            }
            if (valueNode) {
              visitChildren(valueNode, parentId);
            }
          }
        }
        return;
      }

      case 'class_declaration':
      case 'abstract_class_declaration': {
        const nameNode = node.childForFieldName('name');
        const className = nameNode?.text ?? '<anonymous>';
        const classSym = addSymbol('class', className, node, parentId, isExportContext);
        extractClassHeritage(node, classSym, filePath, relationships);

        const body = node.childForFieldName('body');
        if (body) {
          visitClassBody(body, classSym.id);
        }
        return;
      }

      case 'interface_declaration': {
        const nameNode = node.childForFieldName('name');
        const interfaceName = nameNode?.text ?? '<anonymous>';
        const interfaceSym = addSymbol('interface', interfaceName, node, parentId, isExportContext);
        extractInterfaceHeritage(node, interfaceSym, filePath, relationships);

        const body = node.childForFieldName('body');
        if (body) {
          visitInterfaceBody(body, interfaceSym.id);
        }
        return;
      }

      case 'type_alias_declaration': {
        const nameNode = node.childForFieldName('name');
        if (nameNode) {
          addSymbol('type_alias', nameNode.text, node, parentId, isExportContext);
        }
        return;
      }

      case 'enum_declaration': {
        const nameNode = node.childForFieldName('name');
        if (nameNode) {
          addSymbol('enum', nameNode.text, node, parentId, isExportContext);
        }
        return;
      }

      default: {
        visitChildren(node, parentId);
      }
    }
  }

  function visitChildren(node: SyntaxNode, parentId: string | null): void {
    for (const child of node.namedChildren) {
      visitNode(child, parentId, false);
    }
  }

  function visitClassBody(bodyNode: SyntaxNode, classId: string): void {
    for (const member of bodyNode.namedChildren) {
      if (member.type === 'method_definition') {
        const nameNode = member.childForFieldName('name');
        const methodName = nameNode?.text ?? '<anonymous>';
        const kind: SymbolKind = methodName === 'constructor' ? 'constructor' : 'method';
        const methodSym = addSymbol(kind, methodName, member, classId, false);
        const body = member.childForFieldName('body');
        if (body) {
          visitChildren(body, methodSym.id);
        }
      } else if (member.type === 'public_field_definition' || member.type === 'field_definition') {
        const nameNode = member.childForFieldName('name');
        if (nameNode) {
          addSymbol('property', nameNode.text, member, classId, false);
        }
      }
    }
  }

  function visitInterfaceBody(bodyNode: SyntaxNode, interfaceId: string): void {
    for (const member of bodyNode.namedChildren) {
      if (member.type === 'property_signature') {
        const nameNode = member.childForFieldName('name');
        if (nameNode) {
          addSymbol('property', nameNode.text, member, interfaceId, false);
        }
      } else if (member.type === 'method_signature') {
        const nameNode = member.childForFieldName('name');
        if (nameNode) {
          addSymbol('method', nameNode.text, member, interfaceId, false);
        }
      }
    }
  }

  visitChildren(rootNode, null);

  return { symbols, relationships };
}

function extractBindingNames(nameNode: SyntaxNode): string[] {
  if (nameNode.type === 'identifier') {
    return [nameNode.text];
  }
  if (nameNode.type === 'object_pattern' || nameNode.type === 'array_pattern') {
    const names: string[] = [];
    for (const child of nameNode.namedChildren) {
      if (child.type === 'shorthand_property_identifier_pattern' || child.type === 'identifier') {
        names.push(child.text);
      } else if (child.type === 'pair_pattern') {
        const value = child.childForFieldName('value');
        if (value) {
          names.push(...extractBindingNames(value));
        }
      } else if (child.type === 'assignment_pattern') {
        const left = child.childForFieldName('left');
        if (left) {
          names.push(...extractBindingNames(left));
        }
      } else if (child.type === 'rest_pattern') {
        const arg = child.namedChildren[0];
        if (arg) {
          names.push(...extractBindingNames(arg));
        }
      }
    }
    return names;
  }
  return [nameNode.text];
}

function extractClassHeritage(
  classNode: SyntaxNode,
  classSym: ExtractedSymbol,
  filePath: string,
  relationships: ExtractedRelationship[],
): void {
  const heritage = classNode.namedChildren.find((child) => child.type === 'class_heritage');
  if (!heritage) {
    return;
  }

  for (const clause of heritage.namedChildren) {
    if (clause.type === 'extends_clause') {
      const targetNode = clause.namedChildren[0];
      if (targetNode) {
        addRelationship('extends', classSym, targetNode, filePath, relationships);
      }
    } else if (clause.type === 'implements_clause') {
      for (const targetNode of clause.namedChildren) {
        addRelationship('implements', classSym, targetNode, filePath, relationships);
      }
    } else if (clause.type === 'identifier' || clause.type === 'member_expression') {
      addRelationship('extends', classSym, clause, filePath, relationships);
    }
  }
}

function extractInterfaceHeritage(
  interfaceNode: SyntaxNode,
  interfaceSym: ExtractedSymbol,
  filePath: string,
  relationships: ExtractedRelationship[],
): void {
  const extendsClause = interfaceNode.namedChildren.find(
    (child) => child.type === 'extends_type_clause',
  );
  if (!extendsClause) {
    return;
  }

  for (const targetNode of extendsClause.namedChildren) {
    addRelationship('extends', interfaceSym, targetNode, filePath, relationships);
  }
}

function addRelationship(
  kind: 'extends' | 'implements',
  sourceSym: ExtractedSymbol,
  targetNode: SyntaxNode,
  filePath: string,
  relationships: ExtractedRelationship[],
): void {
  const targetName = normalizeTypeTargetName(targetNode);
  if (!targetName) {
    return;
  }

  const location = getNodeLocation(targetNode);
  relationships.push({
    id: makeStableId('rel', filePath, `${kind}:${sourceSym.name}->${targetName}`, location),
    filePath,
    kind,
    sourceSymbolId: sourceSym.id,
    sourceName: sourceSym.name,
    targetName,
    detectionMode: 'syntactic',
    resolvedTargetSymbolId: null,
    location,
  });
}

function normalizeTypeTargetName(node: SyntaxNode): string {
  if (node.type === 'generic_type') {
    const nameNode = node.childForFieldName('name') ?? node.namedChildren[0];
    return nameNode?.text ?? node.text;
  }
  return node.text;
}
